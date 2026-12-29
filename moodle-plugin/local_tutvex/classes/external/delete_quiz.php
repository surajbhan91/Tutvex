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
 * Removes one test from a tutor's course, with its attempts.
 */
class delete_quiz extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course of the tutor'),
            'quizid' => new external_value(PARAM_INT, 'Quiz in that course'),
        ]);
    }

    public static function execute(int $courseid, int $quizid): array {
        global $CFG, $DB;
        $p = self::validate_parameters(self::execute_parameters(), compact('courseid', 'quizid'));
        $system = context_system::instance();
        self::validate_context($system);
        require_capability('local/tutvex:manage', $system);
        require_once($CFG->dirroot . '/course/lib.php');

        $course = $DB->get_record('course', ['id' => $p['courseid']], '*', MUST_EXIST);
        if (strpos($course->shortname, 'tutvex-') !== 0) {
            throw new \moodle_exception('nopermissions', 'error', '', 'tests outside a Tutvex course');
        }
        $quiz = $DB->get_record('quiz', ['id' => $p['quizid'], 'course' => $course->id], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('quiz', $quiz->id, $course->id, false, MUST_EXIST);
        course_delete_module($cm->id);
        rebuild_course_cache($course->id, true);
        return ['deleted' => true];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure(['deleted' => new external_value(PARAM_BOOL, 'True when removed')]);
    }
}
