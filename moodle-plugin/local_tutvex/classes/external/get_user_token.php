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
use core_external\util;

/**
 * Gives the Tutvex backend a token to act as one user through the "Tutvex user" service.
 */
class get_user_token extends external_api {
    /** How long a token lasts. Long enough for the longest exam plus review. */
    const LIFETIME = 12 * HOURSECS;

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'userid' => new external_value(PARAM_INT, 'Moodle id of the user'),
        ]);
    }

    public static function execute(int $userid): array {
        global $DB;
        ['userid' => $userid] = self::validate_parameters(self::execute_parameters(), ['userid' => $userid]);
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/tutvex:manage', $context);

        $user = \core_user::get_user($userid, '*', MUST_EXIST);
        \core_user::require_active_user($user);
        if (is_siteadmin($user) || has_capability('local/tutvex:manage', $context, $user)) {
            // Never hand out a way to act as an administrator or as the service account itself.
            throw new \moodle_exception('nopermissions', 'error', '', 'token for a privileged account');
        }

        $service = $DB->get_record('external_services', ['shortname' => 'tutvex_user', 'enabled' => 1], '*', MUST_EXIST);
        $now = time();
        // Reuse a token that still has a comfortable time left, so one exam keeps one token.
        $existing = $DB->get_records_select(
            'external_tokens',
            'userid = ? AND externalserviceid = ? AND tokentype = ? AND validuntil > ?',
            [$user->id, $service->id, EXTERNAL_TOKEN_PERMANENT, $now + self::LIFETIME / 2],
            'validuntil DESC',
            '*',
            0,
            1
        );
        if ($existing) {
            $row = reset($existing);
            return ['token' => $row->token, 'validuntil' => (int) $row->validuntil];
        }
        $DB->delete_records_select(
            'external_tokens',
            'userid = ? AND externalserviceid = ? AND validuntil > 0 AND validuntil < ?',
            [$user->id, $service->id, $now]
        );
        $validuntil = $now + self::LIFETIME;
        $token = util::generate_token(EXTERNAL_TOKEN_PERMANENT, $service, $user->id, $context, $validuntil, '', 'Tutvex backend');
        return ['token' => $token, 'validuntil' => $validuntil];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'token' => new external_value(PARAM_ALPHANUM, 'Token for the Tutvex user service'),
            'validuntil' => new external_value(PARAM_INT, 'When it stops working'),
        ]);
    }
}
