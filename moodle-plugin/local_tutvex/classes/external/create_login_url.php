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
use core_external\external_single_structure;
use core_external\external_value;

/**
 * Makes a link that signs one user in once. The Tutvex backend asks for it after checking its own login.
 */
class create_login_url extends external_api {
    /** The link must be opened within this many seconds. */
    const LIFETIME = 60;

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'userid' => new external_value(PARAM_INT, 'Moodle id of the user'),
            'wantsurl' => new external_value(PARAM_LOCALURL, 'Page on this site to open after signing in', VALUE_DEFAULT, ''),
        ]);
    }

    public static function execute(int $userid, string $wantsurl = ''): array {
        global $DB;
        ['userid' => $userid, 'wantsurl' => $wantsurl] = self::validate_parameters(
            self::execute_parameters(),
            ['userid' => $userid, 'wantsurl' => $wantsurl]
        );
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/tutvex:manage', $context);

        $user = \core_user::get_user($userid, '*', MUST_EXIST);
        \core_user::require_active_user($user);
        if (is_siteadmin($user) || has_capability('local/tutvex:manage', $context, $user)) {
            throw new \moodle_exception('nopermissions', 'error', '', 'sign-in link for a privileged account');
        }

        $now = time();
        $DB->delete_records_select('local_tutvex_loginkey', 'timeexpires < ?', [$now]);
        $key = bin2hex(random_bytes(32));
        $DB->insert_record('local_tutvex_loginkey', (object) [
            'userid' => $user->id,
            'keyhash' => hash('sha256', $key),
            'wantsurl' => $wantsurl === '' ? null : \core_text::substr($wantsurl, 0, 255),
            'timecreated' => $now,
            'timeexpires' => $now + self::LIFETIME,
        ]);
        $url = new \moodle_url('/local/tutvex/login.php', ['key' => $key]);
        return ['url' => $url->out(false), 'expires' => $now + self::LIFETIME];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'url' => new external_value(PARAM_URL, 'Single-use sign-in link'),
            'expires' => new external_value(PARAM_INT, 'When the link stops working'),
        ]);
    }
}
