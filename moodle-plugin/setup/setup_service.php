<?php
// One-time setup of the Tutvex backend's access to Moodle. Safe to run again: it only adds what is missing.
// Run on the Moodle server:  sudo -u www-data php setup_service.php /var/www/moodle [token-file]
// The token is written to the file (default: printed) and is the only secret this creates.

define('CLI_SCRIPT', true);
$moodleroot = $argv[1] ?? '/var/www/moodle';
$tokenfile = $argv[2] ?? null;
require($moodleroot . '/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->dirroot . '/user/lib.php');
require_once($CFG->libdir . '/accesslib.php');

$system = context_system::instance();

// 1. Web services over REST.
set_config('enablewebservices', 1);
$protocols = array_filter(explode(',', (string) get_config('core', 'webserviceprotocols')));
if (!in_array('rest', $protocols)) {
    $protocols[] = 'rest';
    set_config('webserviceprotocols', implode(',', $protocols));
}

// 2. A role for the backend's service account: what the integration needs and nothing else.
$role = $DB->get_record('role', ['shortname' => 'tutvexservice']);
$roleid = $role ? $role->id : create_role('Tutvex backend service', 'tutvexservice', 'Used only by the Tutvex backend service account.');
set_role_contextlevels($roleid, [CONTEXT_SYSTEM]);
$caps = [
    'webservice/rest:use', 'local/tutvex:manage',
    'moodle/user:create', 'moodle/user:update', 'moodle/user:viewdetails', 'moodle/user:viewalldetails', 'moodle/user:viewhiddendetails',
    'moodle/category:manage', 'moodle/course:create', 'moodle/course:update', 'moodle/course:view', 'moodle/course:viewhiddencourses',
    'moodle/course:managegroups', 'moodle/site:accessallgroups', 'moodle/cohort:manage',
    'enrol/manual:enrol', 'enrol/manual:unenrol', 'moodle/role:assign',
    'mod/quiz:view', 'mod/quiz:viewreports', 'moodle/grade:viewall',
    // Building and removing tests for tutors (local_tutvex_create_quiz / delete_quiz).
    'moodle/course:manageactivities', 'mod/quiz:addinstance', 'mod/quiz:manage',
    'moodle/question:add', 'moodle/question:managecategory', 'moodle/question:useall', 'moodle/question:editall',
];
foreach ($caps as $cap) {
    if (get_capability_info($cap)) {
        assign_capability($cap, CAP_ALLOW, $roleid, $system->id, true);
    } else {
        cli_writeln("skipped unknown capability $cap");
    }
}
// It may enrol people as students and teachers, and nothing higher.
foreach (['student', 'editingteacher', 'teacher'] as $shortname) {
    $target = $DB->get_record('role', ['shortname' => $shortname]);
    if ($target && !$DB->record_exists('role_allow_assign', ['roleid' => $roleid, 'allowassign' => $target->id])) {
        core_role_set_assign_allowed($roleid, $target->id);
    }
}

// 3. Every signed-in user may be reached over REST, but only with a token, and tokens for people are
//    made only by local_tutvex_get_user_token for the backend.
$userrole = $DB->get_record('role', ['shortname' => 'user'], '*', MUST_EXIST);
assign_capability('webservice/rest:use', CAP_ALLOW, $userrole->id, $system->id, true);

// 4. The service account. It has a random password nobody knows; it is used through its token only.
$account = $DB->get_record('user', ['username' => 'tutvex_api', 'mnethostid' => $CFG->mnet_localhost_id]);
if (!$account) {
    $id = user_create_user((object) [
        'username' => 'tutvex_api', 'auth' => 'manual', 'confirmed' => 1, 'mnethostid' => $CFG->mnet_localhost_id,
        'firstname' => 'Tutvex', 'lastname' => 'Backend', 'email' => 'tutvex-api@exam.tutvex.com',
        'password' => 'Aa1!' . bin2hex(random_bytes(24)),
    ], true, false);
    $account = $DB->get_record('user', ['id' => $id], '*', MUST_EXIST);
}
role_assign($roleid, $account->id, $system->id);

// 5. Only that account may use the backend service.
$service = $DB->get_record('external_services', ['shortname' => 'tutvex_backend'], '*', MUST_EXIST);
if (!$DB->record_exists('external_services_users', ['externalserviceid' => $service->id, 'userid' => $account->id])) {
    $DB->insert_record('external_services_users', (object) [
        'externalserviceid' => $service->id, 'userid' => $account->id, 'timecreated' => time(),
    ]);
}

// 6. Its token. One is enough; an existing one is kept.
$existing = $DB->get_record('external_tokens', ['userid' => $account->id, 'externalserviceid' => $service->id]);
$token = $existing ? $existing->token
    : \core_external\util::generate_token(EXTERNAL_TOKEN_PERMANENT, $service, $account->id, $system, 0, '', 'Tutvex backend service');

accesslib_clear_all_caches(true);
purge_all_caches();

if ($tokenfile) {
    file_put_contents($tokenfile, $token . "\n");
    chmod($tokenfile, 0600);
    cli_writeln("done: service account id {$account->id}, role id $roleid, token written to $tokenfile");
} else {
    cli_writeln($token);
}
