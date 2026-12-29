<?php
// STAGING ONLY. Adds one sample test with five questions (imported from GIFT text) to a course,
// to try the apps against.
// Run on the Moodle server:  sudo -u www-data php sample_test.php /var/www/moodle <courseid>
define('CLI_SCRIPT', true);
$moodleroot = $argv[1] ?? '/var/www/moodle';
$courseid = (int) ($argv[2] ?? 0);
require($moodleroot . '/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->dirroot . '/mod/quiz/locallib.php');
require_once($CFG->libdir . '/questionlib.php');
require_once($CFG->dirroot . '/question/format.php');
require_once($CFG->dirroot . '/question/format/gift/format.php');

$course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);
\core\session\manager::set_user(get_admin());

$name = 'Sample test: fractions and decimals';
$quiz = $DB->get_record('quiz', ['course' => $course->id, 'name' => $name]);
if (!$quiz) {
    $module = (object) [
        'modulename' => 'quiz', 'course' => $course->id, 'section' => 1, 'visible' => 1,
        'name' => $name, 'introeditor' => ['text' => 'Five questions of different kinds. Staging sample.', 'format' => FORMAT_HTML, 'itemid' => 0],
        'cmidnumber' => '', 'groupmode' => 0, 'groupingid' => 0,
        'timeopen' => 0, 'timeclose' => 0, 'timelimit' => 10 * MINSECS, 'overduehandling' => 'autosubmit', 'graceperiod' => 0,
        'attempts' => 0, 'grademethod' => QUIZ_GRADEHIGHEST, 'grade' => 10, 'questionsperpage' => 1, 'navmethod' => 'free',
        'shuffleanswers' => 1, 'preferredbehaviour' => 'deferredfeedback', 'quizpassword' => '', 'subnet' => '',
        'browsersecurity' => '-', 'decimalpoints' => 2, 'questiondecimalpoints' => -1,
    ] ;
    foreach (\mod_quiz\admin\review_setting::fields() as $field => $unused) {
        foreach (['during', 'immediately', 'open', 'closed'] as $when) {
            $module->{$field . $when} = ($when === 'during' && $field !== 'attempt') ? 0 : 1;
        }
    }
    $created = create_module($module);
    $quiz = $DB->get_record('quiz', ['id' => $created->instance], '*', MUST_EXIST);
}
$cm = get_coursemodule_from_instance('quiz', $quiz->id, $course->id, false, MUST_EXIST);
$quiz->cmid = $cm->id;
$context = context_module::instance($cm->id);

if (!$DB->record_exists('quiz_slots', ['quizid' => $quiz->id])) {
    $category = question_get_default_category($context->id, true);
    $gift = <<<'GIFT'
::Equivalent fraction::Which fraction is equal to 1/2? {=2/4 ~1/3 ~3/5 ~2/3}

::Greater than a half::Which of these are greater than 0.5? (choose all that apply) {~%50%0.75 ~%50%3/5 ~%-50%0.25 ~%-50%2/5}

::Decimal of a quarter::0.25 is the same as 1/4. {TRUE}

::Add decimals::What is 2.5 + 1.75? {#4.25:0.001}

::Explain::Explain in your own words how to change 3/4 into a decimal. {}
GIFT;
    $file = make_request_directory() . '/sample.gift';
    file_put_contents($file, $gift);
    $format = new qformat_gift();
    $format->setCategory($category);
    $format->setContexts([$context]);
    $format->setCourse($course);
    $format->setFilename($file);
    $format->setRealfilename('sample.gift');
    $format->setMatchgrades('nearest');
    $format->setCatfromfile(false);
    $format->setContextfromfile(false);
    $format->setStoponerror(true);
    $format->set_display_progress(false);
    if (!$format->importpreprocess() || !$format->importprocess() || !$format->importpostprocess()) {
        cli_error('question import failed');
    }
    foreach ($format->questionids as $questionid) {
        quiz_add_quiz_question($questionid, $quiz, 0, 2);
    }
    \mod_quiz\quiz_settings::create($quiz->id)->get_grade_calculator()->recompute_quiz_sumgrades();
}
rebuild_course_cache($course->id, true);
$slots = $DB->count_records('quiz_slots', ['quizid' => $quiz->id]);
cli_writeln("quiz {$quiz->id} (module {$cm->id}) in course {$course->id}: $slots questions");
