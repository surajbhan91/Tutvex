<?php
// This file is part of the Tutvex integration for Moodle.
//
// It is free software: you can redistribute it and/or modify it under the terms of the
// GNU General Public License as published by the Free Software Foundation, either
// version 3 of the License, or (at your option) any later version.

defined('MOODLE_INTERNAL') || die();

$capabilities = [
    // Held only by the Tutvex backend's service account. It lets the backend act for any user,
    // so it is never given to a person's role by default.
    'local/tutvex:manage' => [
        'riskbitmask' => RISK_PERSONAL | RISK_CONFIG,
        'captype' => 'write',
        'contextlevel' => CONTEXT_SYSTEM,
        'archetypes' => [],
    ],
];
