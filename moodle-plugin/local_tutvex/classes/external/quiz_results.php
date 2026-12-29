<?php
// This file is part of the Tutvex integration for Moodle.
//
// It is free software: you can redistribute it and/or modify it under the terms of the
// GNU General Public License as published by the Free Software Foundation, either
// version 3 of the License, or (at your option) any later version.

namespace local_tutvex\external;

use context_system;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;

defined('MOODLE_INTERNAL') || die();

/**
 * Who has taken a test and what they scored, for the tutor's results screen.
 */
class quiz_results extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course of the tutor'),
            'quizid' => new external_value(PARAM_INT, 'Quiz in that course'),
        ]);
    }

    public static function execute(int $courseid, int $quizid): array {
        global $DB;
        $p = self::validate_parameters(self::execute_parameters(), compact('courseid', 'quizid'));
        $system = context_system::instance();
        self::validate_context($system);
        require_capability('local/tutvex:manage', $system);

        $quiz = $DB->get_record('quiz', ['id' => $p['quizid'], 'course' => $p['courseid']], '*', MUST_EXIST);
        $scale = $quiz->sumgrades > 0 ? $quiz->grade / $quiz->sumgrades : 0;
        $rows = $DB->get_records_sql(
            "SELECT a.id, a.userid, a.attempt, a.state, a.sumgrades, a.timestart, a.timefinish,
                    u.firstname, u.lastname, u.idnumber
               FROM {quiz_attempts} a
               JOIN {user} u ON u.id = a.userid
              WHERE a.quiz = ? AND a.preview = 0 AND u.idnumber LIKE ?
           ORDER BY a.timestart DESC",
            [$quiz->id, 'tutvex-student-%'], 0, 500);
        $attempts = [];
        foreach ($rows as $row) {
            $attempts[] = [
                'id' => (int) $row->id,
                'studentidnumber' => (string) $row->idnumber,
                'studentname' => trim($row->firstname . ' ' . ($row->lastname === '.' ? '' : $row->lastname)),
                'attempt' => (int) $row->attempt,
                'state' => (string) $row->state,
                'graded' => $row->sumgrades !== null,
                'marks' => $row->sumgrades === null ? 0.0 : round($row->sumgrades * $scale, 2),
                'timestart' => (int) $row->timestart,
                'timefinish' => (int) $row->timefinish,
            ];
        }
        $questions = (int) $DB->count_records('quiz_slots', ['quizid' => $quiz->id]);
        return [
            'name' => format_string($quiz->name), 'maxmarks' => (float) $quiz->grade, 'questions' => $questions,
            'attempts' => $attempts,
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'name' => new external_value(PARAM_TEXT, 'Name of the test'),
            'maxmarks' => new external_value(PARAM_FLOAT, 'Marks the test is out of'),
            'questions' => new external_value(PARAM_INT, 'Number of questions'),
            'attempts' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'Attempt id'),
                'studentidnumber' => new external_value(PARAM_RAW, 'tutvex-student-<Tutvex id>'),
                'studentname' => new external_value(PARAM_TEXT, 'Name of the student'),
                'attempt' => new external_value(PARAM_INT, 'Attempt number'),
                'state' => new external_value(PARAM_ALPHA, 'inprogress, finished, ...'),
                'graded' => new external_value(PARAM_BOOL, 'False while written answers wait for marking'),
                'marks' => new external_value(PARAM_FLOAT, 'Marks out of maxmarks'),
                'timestart' => new external_value(PARAM_INT, 'Started'),
                'timefinish' => new external_value(PARAM_INT, 'Handed in, 0 if not yet'),
            ])),
        ]);
    }
}
