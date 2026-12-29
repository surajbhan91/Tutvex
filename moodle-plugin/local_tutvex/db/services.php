<?php
// This file is part of the Tutvex integration for Moodle.
//
// It is free software: you can redistribute it and/or modify it under the terms of the
// GNU General Public License as published by the Free Software Foundation, either
// version 3 of the License, or (at your option) any later version.

defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_tutvex_get_user_token' => [
        'classname' => 'local_tutvex\\external\\get_user_token',
        'description' => 'Returns a short-lived web service token for one user, for the Tutvex backend to act as that user.',
        'type' => 'write',
        'capabilities' => 'local/tutvex:manage',
    ],
    'local_tutvex_create_login_url' => [
        'classname' => 'local_tutvex\\external\\create_login_url',
        'description' => 'Returns a single-use link that signs one user in to this site.',
        'type' => 'write',
        'capabilities' => 'local/tutvex:manage',
    ],
    'local_tutvex_create_quiz' => [
        'classname' => 'local_tutvex\\external\\create_quiz',
        'description' => 'Makes a test with its questions in a tutor course.',
        'type' => 'write',
        'capabilities' => 'local/tutvex:manage',
    ],
    'local_tutvex_quiz_results' => [
        'classname' => 'local_tutvex\\external\\quiz_results',
        'description' => 'Attempts and marks of one test.',
        'type' => 'read',
        'capabilities' => 'local/tutvex:manage',
    ],
    'local_tutvex_delete_quiz' => [
        'classname' => 'local_tutvex\\external\\delete_quiz',
        'description' => 'Removes a test from a tutor course.',
        'type' => 'write',
        'capabilities' => 'local/tutvex:manage',
    ],
    'local_tutvex_quiz_kinds' => [
        'classname' => 'local_tutvex\\external\\quiz_kinds',
        'description' => 'Says which quizzes of tutor courses are exams.',
        'type' => 'read',
        'capabilities' => 'local/tutvex:manage',
    ],
];

$services = [
    // Used with the service account's token only. Restricted to authorised users.
    'Tutvex backend' => [
        'shortname' => 'tutvex_backend',
        'enabled' => 1,
        'restrictedusers' => 1,
        'downloadfiles' => 1,
        'uploadfiles' => 1,
        'functions' => [
            'local_tutvex_get_user_token',
            'local_tutvex_create_login_url',
            'local_tutvex_create_quiz',
            'local_tutvex_quiz_results',
            'local_tutvex_delete_quiz',
            'local_tutvex_quiz_kinds',
            'core_webservice_get_site_info',
            'core_user_create_users',
            'core_user_update_users',
            'core_user_get_users_by_field',
            'core_course_create_categories',
            'core_course_create_courses',
            'core_course_get_courses_by_field',
            'core_enrol_get_users_courses',
            'enrol_manual_enrol_users',
            'core_group_create_groups',
            'core_group_add_group_members',
            'core_cohort_create_cohorts',
            'mod_quiz_get_quizzes_by_courses',
            'gradereport_user_get_grade_items',
        ],
    ],
    // What a student's or tutor's own token may do. Tokens for it are only ever issued to the
    // Tutvex backend (local_tutvex_get_user_token), never to a browser or the app.
    'Tutvex user' => [
        'shortname' => 'tutvex_user',
        'enabled' => 1,
        'restrictedusers' => 0,
        'downloadfiles' => 1,
        'uploadfiles' => 1,
        'functions' => [
            'core_webservice_get_site_info',
            'core_enrol_get_users_courses',
            'mod_quiz_get_quizzes_by_courses',
            'mod_quiz_view_quiz',
            'mod_quiz_get_quiz_access_information',
            'mod_quiz_get_attempt_access_information',
            'mod_quiz_get_user_quiz_attempts',
            'mod_quiz_get_user_best_grade',
            'mod_quiz_get_combined_review_options',
            'mod_quiz_start_attempt',
            'mod_quiz_get_attempt_data',
            'mod_quiz_get_attempt_summary',
            'mod_quiz_save_attempt',
            'mod_quiz_process_attempt',
            'mod_quiz_get_attempt_review',
            'mod_quiz_view_attempt',
            'mod_quiz_view_attempt_summary',
            'mod_quiz_view_attempt_review',
            'mod_quiz_get_quiz_feedback_for_grade',
            'gradereport_user_get_grade_items',
        ],
    ],
];
