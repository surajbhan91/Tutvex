<?php
// This file is part of the Tutvex integration for Moodle.
//
// It is free software: you can redistribute it and/or modify it under the terms of the
// GNU General Public License as published by the Free Software Foundation, either
// version 3 of the License, or (at your option) any later version.

/**
 * Signs a user in with a single-use key made by local_tutvex_create_login_url.
 */

// phpcs:ignore moodle.Files.RequireLogin.Missing -- this page is the login.
require(__DIR__ . '/../../config.php');

$key = required_param('key', PARAM_ALPHANUM);
$PAGE->set_url(new moodle_url('/local/tutvex/login.php'));
$PAGE->set_context(context_system::instance());

$now = time();
$record = $DB->get_record('local_tutvex_loginkey', ['keyhash' => hash('sha256', $key)]);
if ($record) {
    // Used once: gone before anything else happens, whether or not the sign-in then succeeds.
    $DB->delete_records('local_tutvex_loginkey', ['id' => $record->id]);
}
if (!$record || $record->timeexpires < $now) {
    throw new moodle_exception('loginlinkinvalid', 'local_tutvex');
}

$user = core_user::get_user($record->userid, '*', MUST_EXIST);
core_user::require_active_user($user);
if (is_siteadmin($user)) {
    throw new moodle_exception('loginlinkinvalid', 'local_tutvex');
}

if (!isloggedin() || isguestuser() || $USER->id != $user->id) {
    // Starts a new session for this person, replacing whoever was signed in on this browser.
    complete_user_login($user);
}

$target = $record->wantsurl ? new moodle_url($record->wantsurl) : new moodle_url('/my/');
redirect($target);
