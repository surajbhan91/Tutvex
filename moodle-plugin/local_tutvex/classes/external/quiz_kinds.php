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
 * Says which quizzes in the given tutor courses are exams. The kind is kept in the activity's ID number.
 */
class quiz_kinds extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseids' => new external_multiple_structure(new external_value(PARAM_INT, 'Course id'), 'Tutor courses'),
        ]);
    }

    public static function execute(array $courseids): array {
        global $DB;
        $p = self::validate_parameters(self::execute_parameters(), compact('courseids'));
        $system = context_system::instance();
        self::validate_context($system);
        require_capability('local/tutvex:manage', $system);
        $ids = array_slice(array_unique(array_map('intval', $p['courseids'])), 0, 200);
        if (!$ids) {
            return ['quizzes' => []];
        }
        [$in, $params] = $DB->get_in_or_equal($ids, SQL_PARAMS_NAMED);
        $rows = $DB->get_records_sql(
            "SELECT cm.id, cm.instance, cm.idnumber
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module AND m.name = 'quiz'
              WHERE cm.course $in", $params);
        $out = [];
        foreach ($rows as $row) {
            $out[] = ['quizid' => (int) $row->instance, 'kind' => $row->idnumber === 'tutvex-exam' ? 'exam' : 'test'];
        }
        return ['quizzes' => $out];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'quizzes' => new external_multiple_structure(new external_single_structure([
                'quizid' => new external_value(PARAM_INT, 'Quiz id'),
                'kind' => new external_value(PARAM_ALPHA, 'test or exam'),
            ])),
        ]);
    }
}
