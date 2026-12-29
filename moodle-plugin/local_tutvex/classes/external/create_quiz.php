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
 * Makes one test (a quiz) with its questions in a tutor's course. The Tutvex backend calls it after
 * checking that the course belongs to the signed-in tutor; questions arrive as GIFT text it wrote.
 */
class create_quiz extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course of the tutor'),
            'name' => new external_value(PARAM_TEXT, 'Name of the test'),
            'intro' => new external_value(PARAM_TEXT, 'Instructions shown before the test', VALUE_DEFAULT, ''),
            'timelimit' => new external_value(PARAM_INT, 'Time limit in seconds, 0 for none', VALUE_DEFAULT, 0),
            'timeopen' => new external_value(PARAM_INT, 'When the test opens, 0 for now', VALUE_DEFAULT, 0),
            'timeclose' => new external_value(PARAM_INT, 'When the test closes, 0 for never', VALUE_DEFAULT, 0),
            'attempts' => new external_value(PARAM_INT, 'Attempts allowed, 0 for unlimited', VALUE_DEFAULT, 1),
            'gift' => new external_value(PARAM_RAW, 'The questions in GIFT format'),
            'marks' => new external_multiple_structure(new external_value(PARAM_FLOAT, 'Marks of a question'), 'In question order'),
            'kind' => new external_value(PARAM_ALPHA, 'test or exam', VALUE_DEFAULT, 'test'),
        ]);
    }

    public static function execute(int $courseid, string $name, string $intro, int $timelimit, int $timeopen,
            int $timeclose, int $attempts, string $gift, array $marks, string $kind = 'test'): array {
        global $CFG, $DB;
        $p = self::validate_parameters(self::execute_parameters(), compact(
            'courseid', 'name', 'intro', 'timelimit', 'timeopen', 'timeclose', 'attempts', 'gift', 'marks', 'kind'));
        $exam = $p['kind'] === 'exam';
        if ($exam && ($p['timeclose'] <= 0 || $p['timelimit'] <= 0)) {
            throw new \invalid_parameter_exception('An exam needs a time limit and a closing time.');
        }
        $system = context_system::instance();
        self::validate_context($system);
        require_capability('local/tutvex:manage', $system);

        require_once($CFG->libdir . '/adminlib.php'); // the quiz review settings build on it
        require_once($CFG->dirroot . '/course/lib.php');
        require_once($CFG->dirroot . '/course/modlib.php');
        require_once($CFG->dirroot . '/mod/quiz/locallib.php');
        require_once($CFG->libdir . '/questionlib.php');
        require_once($CFG->dirroot . '/question/format.php');
        require_once($CFG->dirroot . '/question/format/gift/format.php');

        $course = $DB->get_record('course', ['id' => $p['courseid']], '*', MUST_EXIST);
        if (strpos($course->shortname, 'tutvex-') !== 0) {
            throw new \moodle_exception('nopermissions', 'error', '', 'tests outside a Tutvex course');
        }
        $name = trim($p['name']);
        if ($name === '' || count($p['marks']) < 1 || count($p['marks']) > 200 || $p['timelimit'] < 0 || $p['attempts'] < 0) {
            throw new \invalid_parameter_exception('A test needs a name and 1 to 200 questions.');
        }

        $module = (object) [
            'modulename' => 'quiz', 'course' => $course->id, 'section' => 1, 'visible' => 1,
            'name' => \core_text::substr($name, 0, 250),
            'introeditor' => ['text' => s($p['intro']), 'format' => FORMAT_HTML, 'itemid' => 0],
            'cmidnumber' => $exam ? 'tutvex-exam' : 'tutvex-test', 'groupmode' => 0, 'groupingid' => 0,
            'timeopen' => $p['timeopen'], 'timeclose' => $p['timeclose'], 'timelimit' => $p['timelimit'],
            'overduehandling' => 'autosubmit', 'graceperiod' => 0,
            'attempts' => $exam ? 1 : $p['attempts'], 'grademethod' => QUIZ_GRADEHIGHEST, 'grade' => 10, 'questionsperpage' => 1,
            'navmethod' => 'free', 'shuffleanswers' => 1, 'preferredbehaviour' => 'deferredfeedback',
            'quizpassword' => '', 'subnet' => '', 'browsersecurity' => '-', 'decimalpoints' => 2, 'questiondecimalpoints' => -1,
        ];
        // A test: the student sees answers, marks and the right answers once the attempt is handed in.
        // An exam: nothing but their own answers until the exam has closed, so answers cannot be passed on.
        foreach (\mod_quiz\admin\review_setting::fields() as $field => $unused) {
            foreach (['during', 'immediately', 'open', 'closed'] as $when) {
                if ($field === 'attempt') {
                    $on = 1;
                } else if ($when === 'during') {
                    $on = 0;
                } else {
                    $on = ($exam && $when !== 'closed') ? 0 : 1;
                }
                $module->{$field . $when} = $on;
            }
        }
        $created = create_module($module);
        $cmid = (int) $created->coursemodule;
        try {
            $quiz = $DB->get_record('quiz', ['id' => $created->instance], '*', MUST_EXIST);
            $quiz->cmid = $cmid;
            $context = \context_module::instance($cmid);
            $category = question_get_default_category($context->id, true);

            $file = make_request_directory() . '/questions.gift';
            file_put_contents($file, $p['gift']);
            $format = new \qformat_gift();
            $format->setCategory($category);
            $format->setContexts([$context]);
            $format->setCourse($course);
            $format->setFilename($file);
            $format->setRealfilename('questions.gift');
            $format->setMatchgrades('nearest');
            $format->setCatfromfile(false);
            $format->setContextfromfile(false);
            $format->setStoponerror(true);
            $format->set_display_progress(false);
            ob_start(); // the importer prints progress; a web service must not
            $ok = $format->importpreprocess() && $format->importprocess() && $format->importpostprocess();
            ob_end_clean();
            $ids = $ok ? array_values($format->questionids) : [];
            if (count($ids) !== count($p['marks'])) {
                throw new \moodle_exception('importerror', 'question', '', null, 'expected ' . count($p['marks']) . ' questions, got ' . count($ids));
            }
            $total = 0.0;
            foreach ($ids as $i => $questionid) {
                $mark = max(0.25, min(100.0, (float) $p['marks'][$i]));
                quiz_add_quiz_question($questionid, $quiz, 0, $mark);
                $total += $mark;
            }
            \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
            // The test is marked out of the sum of its questions.
            $DB->set_field('quiz', 'grade', $total, ['id' => $quiz->id]);
            $quiz->grade = $total;
            quiz_grade_item_update($quiz);
            rebuild_course_cache($course->id, true);
        } catch (\Throwable $e) {
            if (ob_get_level() > 0) {
                @ob_end_clean();
            }
            course_delete_module($cmid); // no half-made test is left behind
            throw $e;
        }
        return ['quizid' => (int) $quiz->id, 'cmid' => $cmid, 'questions' => count($ids), 'marks' => $total];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'quizid' => new external_value(PARAM_INT, 'Id of the quiz'),
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'questions' => new external_value(PARAM_INT, 'Questions added'),
            'marks' => new external_value(PARAM_FLOAT, 'Total marks'),
        ]);
    }
}
