<?php

/**
 * ТВ-борд тренировки (проба: kasatkin).
 */

require_once __DIR__ . '/pilot_lib.php';
require_once __DIR__ . '/athlete_dossier_lib.php';
require_once __DIR__ . '/exercises_lib.php';
require_once __DIR__ . '/storage_lib.php';
require_once __DIR__ . '/coach_auth_lib.php';

define('LEGION_BOARD_TRIAL_COACH', 'kasatkin');
define('LEGION_BOARD_EVENTS_LIMIT', 40);
define('LEGION_BOARD_PLANS_LIMIT', 200);
define('LEGION_BOARD_TZ', 'Europe/Samara');
/** Последняя минута слота включительно (17:00–17:55 → 55). */
define('LEGION_BOARD_SLOT_END_MINUTE', 55);

function legion_board_timezone() {
    try {
        return new DateTimeZone(LEGION_BOARD_TZ);
    } catch (Exception $e) {
        return new DateTimeZone('UTC');
    }
}

/** Доступные слоты тренировок (час старта). */
function legion_board_slot_hours() {
    return array(17, 18, 19);
}

/**
 * Слот тренировки на табло: HH:00–HH:55 → HH, с HH:56 — перерыв.
 * Не путать с окном авто-отметки (legion_board_checkin_slot).
 */
function legion_board_clock_slot($timestamp = null) {
    $ts = $timestamp === null ? time() : (int) $timestamp;
    $dt = new DateTime('@' . $ts);
    $dt->setTimezone(legion_board_timezone());
    $hour = (int) $dt->format('G');
    $minute = (int) $dt->format('i');
    if (!in_array($hour, legion_board_slot_hours(), true)) {
        return null;
    }
    if ($minute > LEGION_BOARD_SLOT_END_MINUTE) {
        return null;
    }
    return $hour;
}

/**
 * Слот авто-отметки при check-in (Самара):
 * — до 17:25 включительно → 17:00
 * — после 17:25 до 18:25 включительно → 18:00
 * — после 18:25 до 20:30 включительно → 19:00
 * Иначе null (нужен ручной выбор слота).
 */
function legion_board_checkin_slot($timestamp = null) {
    $ts = $timestamp === null ? time() : (int) $timestamp;
    $dt = new DateTime('@' . $ts);
    $dt->setTimezone(legion_board_timezone());
    $minutes = ((int) $dt->format('G')) * 60 + (int) $dt->format('i');
    if ($minutes <= 17 * 60 + 25) {
        return 17;
    }
    if ($minutes <= 18 * 60 + 25) {
        return 18;
    }
    if ($minutes <= 20 * 60 + 30) {
        return 19;
    }
    return null;
}

function legion_board_normalize_slot($slot) {
    $slot = (int) $slot;
    return in_array($slot, legion_board_slot_hours(), true) ? $slot : null;
}

function legion_board_slot_label($slot) {
    $slot = legion_board_normalize_slot($slot);
    if ($slot === null) {
        return '—';
    }
    return sprintf('%02d:00', $slot);
}

function legion_board_slot_end_label($slot) {
    $slot = legion_board_normalize_slot($slot);
    if ($slot === null) {
        return '—';
    }
    return sprintf('%02d:%02d', $slot, LEGION_BOARD_SLOT_END_MINUTE);
}

function legion_board_trial_coach() {
    return LEGION_BOARD_TRIAL_COACH;
}

function legion_board_assert_trial_coach($coachSlug) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    if ($coachSlug !== legion_board_trial_coach()) {
        throw new InvalidArgumentException('ТВ-борд пока доступен только для группы Касаткина');
    }
    return $coachSlug;
}

function legion_board_data_dir() {
    $dir = __DIR__ . '/data/boards';
    if (!is_dir($dir)) {
        if (!@mkdir($dir, 0755, true) && !is_dir($dir)) {
            throw new RuntimeException('Не удалось создать каталог api/data/boards (проверьте права на запись)');
        }
    }
    return $dir;
}

function legion_board_path($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    return legion_board_data_dir() . '/' . $coachSlug . '.json';
}

function legion_board_plans_path($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    return legion_board_data_dir() . '/' . $coachSlug . '_plans.json';
}

function legion_board_today() {
    $dt = new DateTime('now', legion_board_timezone());
    return $dt->format('Y-m-d');
}

function legion_board_empty_state($coachSlug) {
    return array(
        'coach' => $coachSlug,
        'date' => legion_board_today(),
        'planText' => '',
        'planUpdatedAt' => 0,
        'present' => array(),
        'events' => array(),
        'athleteSlots' => array(),
        'slotMode' => 'auto', // auto | manual
        'activeSlot' => null, // 17|18|19 when manual; ignored in auto
        // Журнал посещаемости за день (не очищается вместе с «на зале»)
        // attendance[slot][athleteKey] = { name, checkedInAt, slot }
        'attendance' => array(),
        'attendanceExport' => null, // последний занос в Google: { at, bySlot, count, ok, message }
    );
}

function legion_board_load($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $path = legion_board_path($coachSlug);
    $state = legion_board_empty_state($coachSlug);
    if (is_file($path)) {
        $raw = file_get_contents($path);
        $decoded = json_decode($raw !== false ? $raw : '', true);
        if (is_array($decoded)) {
            if (isset($decoded['planText'])) {
                $state['planText'] = (string) $decoded['planText'];
            }
            if (isset($decoded['planUpdatedAt'])) {
                $state['planUpdatedAt'] = (int) $decoded['planUpdatedAt'];
            }
            if (isset($decoded['present']) && is_array($decoded['present'])) {
                $state['present'] = $decoded['present'];
            }
            if (isset($decoded['events']) && is_array($decoded['events'])) {
                $state['events'] = $decoded['events'];
            }
            if (isset($decoded['date'])) {
                $state['date'] = (string) $decoded['date'];
            }
            if (isset($decoded['athleteSlots']) && is_array($decoded['athleteSlots'])) {
                $state['athleteSlots'] = $decoded['athleteSlots'];
            }
            if (isset($decoded['slotMode']) && ($decoded['slotMode'] === 'manual' || $decoded['slotMode'] === 'auto')) {
                $state['slotMode'] = $decoded['slotMode'];
            }
            if (array_key_exists('activeSlot', $decoded)) {
                $state['activeSlot'] = legion_board_normalize_slot($decoded['activeSlot']);
            }
            if (isset($decoded['attendance']) && is_array($decoded['attendance'])) {
                $state['attendance'] = $decoded['attendance'];
            }
            if (isset($decoded['attendanceExport']) && is_array($decoded['attendanceExport'])) {
                $state['attendanceExport'] = $decoded['attendanceExport'];
            }
        }
    }

    if ($state['date'] !== legion_board_today()) {
        $oldDate = isset($state['date']) ? (string) $state['date'] : '';
        $oldAtt = isset($state['attendance']) && is_array($state['attendance'])
            ? $state['attendance']
            : array();
        $oldExport = isset($state['attendanceExport']) ? $state['attendanceExport'] : null;
        if ($oldDate !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $oldDate)) {
            $hasAtt = false;
            foreach ($oldAtt as $slotRows) {
                if (is_array($slotRows) && count($slotRows) > 0) {
                    $hasAtt = true;
                    break;
                }
            }
            if ($hasAtt || $oldExport) {
                legion_board_attendance_day_put($coachSlug, $oldDate, $oldAtt, $oldExport);
            }
        }
        $planText = $state['planText'];
        $planUpdatedAt = $state['planUpdatedAt'];
        $athleteSlots = isset($state['athleteSlots']) && is_array($state['athleteSlots'])
            ? $state['athleteSlots']
            : array();
        $state = legion_board_empty_state($coachSlug);
        $state['planText'] = $planText;
        $state['planUpdatedAt'] = $planUpdatedAt;
        $state['athleteSlots'] = $athleteSlots; // слоты детей сохраняем между днями
        legion_board_save($coachSlug, $state);
    }

    return $state;
}

function legion_board_save($coachSlug, array $state) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $state['coach'] = $coachSlug;
    $state['date'] = isset($state['date']) ? (string) $state['date'] : legion_board_today();
    $path = legion_board_path($coachSlug);
    if (!storage_write_json($path, $state)) {
        throw new RuntimeException('Не удалось сохранить board state (проверьте права на api/data/boards)');
    }
}

function legion_board_new_plan_id() {
    if (function_exists('random_bytes')) {
        return 'plan_' . bin2hex(random_bytes(6));
    }
    return 'plan_' . uniqid('', true);
}

function legion_board_plans_empty($coachSlug) {
    return array(
        'coach' => $coachSlug,
        'activePlanId' => '',
        'plans' => array(),
    );
}

function legion_board_plans_load($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $path = legion_board_plans_path($coachSlug);
    $data = storage_read_json($path, null);
    if (!is_array($data)) {
        $data = legion_board_plans_empty($coachSlug);
        // Миграция: если в board state был план — переносим как первое занятие.
        $board = legion_board_load($coachSlug);
        $legacy = trim((string) (isset($board['planText']) ? $board['planText'] : ''));
        if ($legacy !== '') {
            $id = legion_board_new_plan_id();
            $now = time();
            $data['plans'][] = array(
                'id' => $id,
                'date' => isset($board['date']) ? (string) $board['date'] : legion_board_today(),
                'title' => 'Тренировка',
                'text' => $legacy,
                'createdAt' => isset($board['planUpdatedAt']) ? (int) $board['planUpdatedAt'] : $now,
                'updatedAt' => isset($board['planUpdatedAt']) ? (int) $board['planUpdatedAt'] : $now,
            );
            $data['activePlanId'] = $id;
            legion_board_plans_save($coachSlug, $data);
        }
        return $data;
    }
    if (!isset($data['plans']) || !is_array($data['plans'])) {
        $data['plans'] = array();
    }
    if (!isset($data['activePlanId'])) {
        $data['activePlanId'] = '';
    }
    $data['coach'] = $coachSlug;
    return $data;
}

function legion_board_plans_save($coachSlug, array $data) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data['coach'] = $coachSlug;
    if (!isset($data['plans']) || !is_array($data['plans'])) {
        $data['plans'] = array();
    }
    if (count($data['plans']) > LEGION_BOARD_PLANS_LIMIT) {
        $data['plans'] = array_slice($data['plans'], 0, LEGION_BOARD_PLANS_LIMIT);
    }
    $path = legion_board_plans_path($coachSlug);
    if (!storage_write_json($path, $data)) {
        throw new RuntimeException('Не удалось сохранить планы (проверьте права на api/data/boards)');
    }
}

function legion_board_plans_sort(array &$plans) {
    usort($plans, function ($a, $b) {
        $ad = isset($a['date']) ? (string) $a['date'] : '';
        $bd = isset($b['date']) ? (string) $b['date'] : '';
        if ($ad !== $bd) {
            return strcmp($bd, $ad);
        }
        $au = isset($a['updatedAt']) ? (int) $a['updatedAt'] : 0;
        $bu = isset($b['updatedAt']) ? (int) $b['updatedAt'] : 0;
        return $bu - $au;
    });
}

function legion_board_find_plan(array $plans, $planId) {
    $planId = (string) $planId;
    foreach ($plans as $i => $plan) {
        if (is_array($plan) && isset($plan['id']) && (string) $plan['id'] === $planId) {
            return $i;
        }
    }
    return -1;
}

function legion_board_active_plan($coachSlug) {
    $data = legion_board_plans_load($coachSlug);
    $plans = $data['plans'];
    $activeId = (string) $data['activePlanId'];
    if ($activeId !== '') {
        $idx = legion_board_find_plan($plans, $activeId);
        if ($idx >= 0) {
            return $plans[$idx];
        }
    }
    // fallback: план на сегодня
    $today = legion_board_today();
    foreach ($plans as $plan) {
        if (is_array($plan) && isset($plan['date']) && (string) $plan['date'] === $today) {
            return $plan;
        }
    }
    return null;
}

/**
 * Создать или обновить план занятия. Если id пустой — новый (или обновление плана на эту дату).
 */
function legion_board_upsert_plan($coachSlug, array $input) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data = legion_board_plans_load($coachSlug);
    $now = time();
    $id = isset($input['id']) ? trim((string) $input['id']) : '';
    $date = isset($input['date']) ? trim((string) $input['date']) : legion_board_today();
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        $date = legion_board_today();
    }
    $title = isset($input['title']) ? trim((string) $input['title']) : '';
    $text = isset($input['text']) ? trim((string) $input['text']) : '';
    if ($title === '') {
        $parts = explode('-', $date);
        $title = 'Тренировка ' . (isset($parts[2], $parts[1]) ? ($parts[2] . '.' . $parts[1]) : $date);
    }
    $activate = !array_key_exists('activate', $input) || !empty($input['activate']);

    $idx = $id !== '' ? legion_board_find_plan($data['plans'], $id) : -1;
    if ($idx < 0 && $id === '') {
        // Обновить существующий план на эту дату, если есть один.
        foreach ($data['plans'] as $i => $plan) {
            if (is_array($plan) && isset($plan['date']) && (string) $plan['date'] === $date) {
                $idx = $i;
                $id = (string) $plan['id'];
                break;
            }
        }
    }

    if ($idx >= 0) {
        $data['plans'][$idx]['date'] = $date;
        $data['plans'][$idx]['title'] = $title;
        $data['plans'][$idx]['text'] = $text;
        $data['plans'][$idx]['updatedAt'] = $now;
        if ($id === '') {
            $id = (string) $data['plans'][$idx]['id'];
        }
    } else {
        if ($id === '') {
            $id = legion_board_new_plan_id();
        }
        $data['plans'][] = array(
            'id' => $id,
            'date' => $date,
            'title' => $title,
            'text' => $text,
            'createdAt' => $now,
            'updatedAt' => $now,
        );
    }

    if ($activate) {
        $data['activePlanId'] = $id;
    }

    legion_board_plans_sort($data['plans']);
    legion_board_plans_save($coachSlug, $data);

    // Дублируем активный текст в board state для совместимости TV.
    $active = legion_board_active_plan($coachSlug);
    if ($active) {
        $state = legion_board_load($coachSlug);
        $state['planText'] = (string) $active['text'];
        $state['planUpdatedAt'] = (int) $active['updatedAt'];
        legion_board_save($coachSlug, $state);
    }

    return array(
        'plan' => $data['plans'][legion_board_find_plan($data['plans'], $id)],
        'plans' => $data['plans'],
        'activePlanId' => $data['activePlanId'],
    );
}

function legion_board_delete_plan($coachSlug, $planId) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data = legion_board_plans_load($coachSlug);
    $idx = legion_board_find_plan($data['plans'], $planId);
    if ($idx < 0) {
        throw new InvalidArgumentException('План не найден');
    }
    array_splice($data['plans'], $idx, 1);
    if ((string) $data['activePlanId'] === (string) $planId) {
        $data['activePlanId'] = !empty($data['plans'][0]['id']) ? (string) $data['plans'][0]['id'] : '';
    }
    legion_board_plans_save($coachSlug, $data);

    $active = legion_board_active_plan($coachSlug);
    $state = legion_board_load($coachSlug);
    $state['planText'] = $active ? (string) $active['text'] : '';
    $state['planUpdatedAt'] = $active ? (int) $active['updatedAt'] : time();
    legion_board_save($coachSlug, $state);

    return $data;
}

function legion_board_activate_plan($coachSlug, $planId) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data = legion_board_plans_load($coachSlug);
    $idx = legion_board_find_plan($data['plans'], $planId);
    if ($idx < 0) {
        throw new InvalidArgumentException('План не найден');
    }
    $data['activePlanId'] = (string) $planId;
    legion_board_plans_save($coachSlug, $data);

    $plan = $data['plans'][$idx];
    $state = legion_board_load($coachSlug);
    $state['planText'] = (string) $plan['text'];
    $state['planUpdatedAt'] = time();
    legion_board_save($coachSlug, $state);

    return $data;
}

function legion_board_athlete_key(array $athlete) {
    if (!empty($athlete['id'])) {
        return 'id:' . (int) $athlete['id'];
    }
    return 'name:' . legion_normalize_person_name(isset($athlete['name']) ? $athlete['name'] : '');
}

function legion_board_new_event_id() {
    if (function_exists('random_bytes')) {
        return 'evt_' . bin2hex(random_bytes(6));
    }
    return 'evt_' . uniqid('', true);
}

function legion_board_push_event($coachSlug, array $event) {
    try {
        $coachSlug = legion_board_assert_trial_coach($coachSlug);
    } catch (Exception $e) {
        return;
    }
    $state = legion_board_load($coachSlug);
    $event['id'] = isset($event['id']) ? (string) $event['id'] : legion_board_new_event_id();
    $event['ts'] = isset($event['ts']) ? (int) $event['ts'] : time();
    $state['events'][] = $event;
    if (count($state['events']) > LEGION_BOARD_EVENTS_LIMIT) {
        $state['events'] = array_slice($state['events'], -LEGION_BOARD_EVENTS_LIMIT);
    }
    legion_board_save($coachSlug, $state);
}

function legion_board_set_plan($coachSlug, $planText, $title = '', $date = '') {
    $result = legion_board_upsert_plan($coachSlug, array(
        'text' => $planText,
        'title' => $title,
        'date' => $date !== '' ? $date : legion_board_today(),
        'activate' => true,
    ));
    return $result;
}

function legion_board_resolved_slot(array $board, $timestamp = null) {
    // Слот всегда по часам (Самара). Ручной режим больше не используем —
    // иначе группа зависает после :55, если когда-то выбрали слот вручную.
    return legion_board_clock_slot($timestamp);
}

/** Ближайший слот после текущего момента (Самара). */
function legion_board_upcoming_slot($timestamp = null) {
    $ts = $timestamp === null ? time() : (int) $timestamp;
    $dt = new DateTime('@' . $ts);
    $dt->setTimezone(legion_board_timezone());
    $nowSec = ((int) $dt->format('G')) * 3600
        + ((int) $dt->format('i')) * 60
        + (int) $dt->format('s');
    $slots = legion_board_slot_hours();
    foreach ($slots as $slot) {
        $startSec = ((int) $slot) * 3600;
        if ($nowSec < $startSec) {
            return array(
                'slot' => (int) $slot,
                'tomorrow' => false,
                'remainingSec' => $startSec - $nowSec,
            );
        }
    }
    $first = isset($slots[0]) ? (int) $slots[0] : 17;
    return array(
        'slot' => $first,
        'tomorrow' => true,
        'remainingSec' => (24 * 3600 - $nowSec) + $first * 3600,
    );
}

/**
 * Слот для списка «на занятии»: часовой (:00–:55), а до старта —
 * ближайшая группа, если на неё уже есть отметки (ранний check-in).
 */
function legion_board_display_slot(array $board, $timestamp = null) {
    $ts = $timestamp === null ? time() : (int) $timestamp;
    $clock = legion_board_clock_slot($ts);
    if ($clock !== null) {
        return $clock;
    }
    $next = legion_board_upcoming_slot($ts);
    if (!empty($next['tomorrow'])) {
        return null;
    }
    $candidate = isset($next['slot']) ? (int) $next['slot'] : null;
    if ($candidate === null) {
        return null;
    }
    $present = isset($board['present']) && is_array($board['present']) ? $board['present'] : array();
    foreach ($present as $row) {
        if (!is_array($row)) {
            continue;
        }
        $rowSlot = isset($row['slot']) ? legion_board_normalize_slot($row['slot']) : null;
        if ($rowSlot === $candidate) {
            return $candidate;
        }
    }
    return null;
}

function legion_board_session_info(array $board, $timestamp = null) {
    $ts = $timestamp === null ? time() : (int) $timestamp;
    $clockSlot = legion_board_clock_slot($ts);
    $checkinSlot = legion_board_checkin_slot($ts);
    $activeSlot = legion_board_resolved_slot($board, $ts);
    $displaySlot = legion_board_display_slot($board, $ts);
    return array(
        'slots' => legion_board_slot_hours(),
        'slotEndMinute' => LEGION_BOARD_SLOT_END_MINUTE,
        'slotMode' => 'auto',
        'activeSlot' => $activeSlot,
        'displaySlot' => $displaySlot,
        'clockSlot' => $clockSlot,
        'checkinSlot' => $checkinSlot,
        'manualSlot' => null,
        'label' => $displaySlot !== null
            ? legion_board_slot_label($displaySlot)
            : ($activeSlot !== null ? legion_board_slot_label($activeSlot) : 'Перерыв'),
        'endsLabel' => $displaySlot !== null
            ? legion_board_slot_end_label($displaySlot)
            : ($activeSlot !== null ? legion_board_slot_end_label($activeSlot) : ''),
        'timezone' => LEGION_BOARD_TZ,
    );
}

function legion_board_set_session($coachSlug, $slotMode, $activeSlot = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $state = legion_board_load($coachSlug);
    $mode = $slotMode === 'manual' ? 'manual' : 'auto';
    $state['slotMode'] = $mode;
    if ($mode === 'manual') {
        $slot = legion_board_normalize_slot($activeSlot);
        if ($slot === null) {
            throw new InvalidArgumentException('Укажите слот 17, 18 или 19');
        }
        $state['activeSlot'] = $slot;
    } else {
        $state['activeSlot'] = null;
    }
    legion_board_save($coachSlug, $state);
    return $state;
}

function legion_board_set_athlete_slot($coachSlug, $athleteKey, $slot) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $athleteKey = trim((string) $athleteKey);
    if ($athleteKey === '') {
        throw new InvalidArgumentException('Не указан спортсмен');
    }
    $state = legion_board_load($coachSlug);
    if (!isset($state['athleteSlots']) || !is_array($state['athleteSlots'])) {
        $state['athleteSlots'] = array();
    }
    $norm = legion_board_normalize_slot($slot);
    if ($norm === null) {
        unset($state['athleteSlots'][$athleteKey]);
    } else {
        $state['athleteSlots'][$athleteKey] = $norm;
    }
    legion_board_save($coachSlug, $state);
    return $state;
}

function legion_board_reset_present($coachSlug, $slot = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $state = legion_board_load($coachSlug);
    $slot = $slot === null ? legion_board_resolved_slot($state) : legion_board_normalize_slot($slot);
    if ($slot === null) {
        $state['present'] = array();
    } else {
        $kept = array();
        foreach ($state['present'] as $key => $row) {
            if (!is_array($row)) {
                continue;
            }
            $rowSlot = isset($row['slot']) ? legion_board_normalize_slot($row['slot']) : null;
            // Старые отметки без слота считаем текущего слота — сбрасываем вместе с ним
            if ($rowSlot !== null && $rowSlot !== $slot) {
                $kept[$key] = $row;
            }
        }
        $state['present'] = $kept;
    }
    $state['events'] = array();
    legion_board_save($coachSlug, $state);
    return $state;
}

function legion_board_checkin($coachSlug, $athleteKey, $name, $action = 'in', $slot = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $athleteKey = trim((string) $athleteKey);
    $name = trim((string) $name);
    if ($athleteKey === '' || $name === '') {
        throw new InvalidArgumentException('Не указан спортсмен');
    }
    $action = $action === 'out' ? 'out' : 'in';
    $state = legion_board_load($coachSlug);
    // Авто-слот по окнам отметки (17:25 / 18:25 / 20:30), не по табло :00–:55
    $slot = $slot === null ? legion_board_checkin_slot() : legion_board_normalize_slot($slot);
    if ($slot === null) {
        throw new InvalidArgumentException('Выберите слот тренировки вручную (17 / 18 / 19).');
    }

    if (!isset($state['attendance']) || !is_array($state['attendance'])) {
        $state['attendance'] = array();
    }

    if ($action === 'out') {
        if (isset($state['present'][$athleteKey])) {
            $rowSlot = isset($state['present'][$athleteKey]['slot'])
                ? legion_board_normalize_slot($state['present'][$athleteKey]['slot'])
                : $slot;
            if ($rowSlot === $slot || $rowSlot === null) {
                unset($state['present'][$athleteKey]);
            }
        }
        $slotKey = (string) $slot;
        if (isset($state['attendance'][$slotKey][$athleteKey])) {
            unset($state['attendance'][$slotKey][$athleteKey]);
            if (empty($state['attendance'][$slotKey])) {
                unset($state['attendance'][$slotKey]);
            }
        }
        legion_board_save($coachSlug, $state);
        return $state;
    }

    $wasPresent = isset($state['present'][$athleteKey])
        && (
            !isset($state['present'][$athleteKey]['slot'])
            || legion_board_normalize_slot($state['present'][$athleteKey]['slot']) === $slot
        );
    $checkedInAt = $wasPresent && !empty($state['present'][$athleteKey]['checkedInAt'])
        ? (int) $state['present'][$athleteKey]['checkedInAt']
        : time();
    $state['present'][$athleteKey] = array(
        'name' => $name,
        'slot' => $slot,
        'checkedInAt' => $checkedInAt,
    );
    // Домашний слот = выбранное время отметки
    if (!isset($state['athleteSlots']) || !is_array($state['athleteSlots'])) {
        $state['athleteSlots'] = array();
    }
    $state['athleteSlots'][$athleteKey] = $slot;
    $slotKey = (string) $slot;
    if (!isset($state['attendance'][$slotKey]) || !is_array($state['attendance'][$slotKey])) {
        $state['attendance'][$slotKey] = array();
    }
    $state['attendance'][$slotKey][$athleteKey] = array(
        'key' => $athleteKey,
        'name' => $name,
        'slot' => $slot,
        'checkedInAt' => $checkedInAt,
    );
    legion_board_save($coachSlug, $state);

    if (!$wasPresent) {
        legion_board_push_event($coachSlug, array(
            'type' => 'checkin',
            'athleteKey' => $athleteKey,
            'name' => $name,
            'payload' => array('slot' => $slot),
        ));
    }

    return legion_board_load($coachSlug);
}

function legion_board_normalize_date($date) {
    $date = trim((string) $date);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        return legion_board_today();
    }
    return $date;
}

function legion_board_attendance_groups(array $board) {
    $raw = isset($board['attendance']) && is_array($board['attendance']) ? $board['attendance'] : array();
    $groups = array();
    $total = 0;
    foreach (legion_board_slot_hours() as $hour) {
        $slotKey = (string) $hour;
        $rows = isset($raw[$slotKey]) && is_array($raw[$slotKey]) ? array_values($raw[$slotKey]) : array();
        usort($rows, function ($a, $b) {
            return strcmp(
                isset($a['name']) ? (string) $a['name'] : '',
                isset($b['name']) ? (string) $b['name'] : ''
            );
        });
        $groups[] = array(
            'slot' => $hour,
            'label' => legion_board_slot_label($hour),
            'count' => count($rows),
            'athletes' => $rows,
        );
        $total += count($rows);
    }
    return array(
        'date' => isset($board['date']) ? (string) $board['date'] : legion_board_today(),
        'total' => $total,
        'groups' => $groups,
        'export' => isset($board['attendanceExport']) ? $board['attendanceExport'] : null,
        'sheetsConfigured' => legion_board_sheets_webhook_url() !== '',
    );
}

function legion_board_attendance_days_path($coachSlug) {
    return legion_board_data_dir() . '/' . $coachSlug . '_attendance_days.json';
}

function legion_board_attendance_days_load($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $path = legion_board_attendance_days_path($coachSlug);
    $data = array('coach' => $coachSlug, 'days' => array());
    if (is_file($path)) {
        $raw = file_get_contents($path);
        $decoded = json_decode($raw !== false ? $raw : '', true);
        if (is_array($decoded)) {
            $data['coach'] = $coachSlug;
            $data['days'] = isset($decoded['days']) && is_array($decoded['days'])
                ? $decoded['days']
                : array();
        }
    }
    return $data;
}

function legion_board_attendance_days_save($coachSlug, array $data) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data['coach'] = $coachSlug;
    if (!isset($data['days']) || !is_array($data['days'])) {
        $data['days'] = array();
    }
    if (count($data['days']) > 400) {
        ksort($data['days']);
        $data['days'] = array_slice($data['days'], -365, null, true);
    }
    $path = legion_board_attendance_days_path($coachSlug);
    if (!storage_write_json($path, $data)) {
        throw new RuntimeException('Не удалось сохранить архив посещаемости');
    }
}

function legion_board_attendance_day_put($coachSlug, $date, array $attendance, $export = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $date = legion_board_normalize_date($date);
    $data = legion_board_attendance_days_load($coachSlug);
    $data['days'][$date] = array(
        'attendance' => $attendance,
        'export' => is_array($export) ? $export : null,
        'savedAt' => time(),
    );
    legion_board_attendance_days_save($coachSlug, $data);
    return $data['days'][$date];
}

/** Посещаемость за дату: сегодня из board, прошлые дни из архива. */
function legion_board_attendance_for_date($coachSlug, $date = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $date = legion_board_normalize_date($date === null ? legion_board_today() : $date);
    $today = legion_board_today();
    if ($date === $today) {
        return legion_board_attendance_groups(legion_board_load($coachSlug));
    }
    $days = legion_board_attendance_days_load($coachSlug);
    $day = isset($days['days'][$date]) && is_array($days['days'][$date])
        ? $days['days'][$date]
        : array();
    return legion_board_attendance_groups(array(
        'date' => $date,
        'attendance' => isset($day['attendance']) && is_array($day['attendance'])
            ? $day['attendance']
            : array(),
        'attendanceExport' => isset($day['export']) && is_array($day['export'])
            ? $day['export']
            : null,
    ));
}

function legion_board_sheets_config() {
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }
    $cfg = array(
        'webhookUrl' => '',
        'secret' => '',
    );
    $path = __DIR__ . '/board_sheets.php';
    if (is_file($path)) {
        $loaded = require $path;
        if (is_array($loaded)) {
            if (!empty($loaded['webhookUrl'])) {
                $cfg['webhookUrl'] = trim((string) $loaded['webhookUrl']);
            }
            if (isset($loaded['secret'])) {
                $cfg['secret'] = (string) $loaded['secret'];
            }
        }
    }
    return $cfg;
}

function legion_board_sheets_webhook_url() {
    $cfg = legion_board_sheets_config();
    return isset($cfg['webhookUrl']) ? trim((string) $cfg['webhookUrl']) : '';
}

/**
 * POST в Apps Script webhook. Возвращает ['ok'=>bool,'http'=>int,'message'=>string,'data'=>array|null].
 */
function legion_board_sheets_request(array $body) {
    $webhook = legion_board_sheets_webhook_url();
    if ($webhook === '') {
        return array(
            'ok' => false,
            'http' => 0,
            'message' => 'Webhook Google Sheets не настроен (api/board_sheets.php).',
            'data' => null,
        );
    }
    $cfg = legion_board_sheets_config();
    if (!empty($cfg['secret'])) {
        $body['secret'] = $cfg['secret'];
    }
    $json = json_encode($body, JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        return array(
            'ok' => false,
            'http' => 0,
            'message' => 'Не удалось закодировать JSON для Google Sheets',
            'data' => null,
        );
    }
    $ch = curl_init($webhook);
    curl_setopt_array($ch, array(
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => array('Content-Type: application/json; charset=utf-8'),
        CURLOPT_POSTFIELDS => $json,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 45,
        CURLOPT_FOLLOWLOCATION => true,
    ));
    $resp = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($resp === false || $code < 200 || $code >= 300) {
        return array(
            'ok' => false,
            'http' => $code,
            'message' => 'Ошибка Google Sheets: ' . ($err !== '' ? $err : ('HTTP ' . $code)),
            'data' => null,
        );
    }
    $decoded = json_decode($resp, true);
    if (!is_array($decoded)) {
        return array(
            'ok' => true,
            'http' => $code,
            'message' => 'Ответ Google Sheets получен',
            'data' => array('raw' => (string) $resp),
        );
    }
    $ok = !isset($decoded['ok']) || !empty($decoded['ok']);
    $message = !empty($decoded['message'])
        ? (string) $decoded['message']
        : ($ok ? 'OK' : 'Ошибка Google Sheets');
    return array(
        'ok' => $ok,
        'http' => $code,
        'message' => $message,
        'data' => $decoded,
    );
}

function legion_board_families_path($coachSlug) {
    return legion_board_data_dir() . '/' . $coachSlug . '_families.json';
}

function legion_board_families_load($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $path = legion_board_families_path($coachSlug);
    $data = array('coach' => $coachSlug, 'families' => array());
    if (is_file($path)) {
        $raw = file_get_contents($path);
        $decoded = json_decode($raw !== false ? $raw : '', true);
        if (is_array($decoded) && isset($decoded['families']) && is_array($decoded['families'])) {
            $data['families'] = legion_board_families_normalize($decoded['families']);
        }
    }
    return $data;
}

function legion_board_families_normalize(array $families) {
    $out = array();
    $seenGroups = array();
    foreach ($families as $group) {
        if (!is_array($group)) {
            continue;
        }
        $names = array();
        $keys = array();
        foreach ($group as $name) {
            $norm = legion_normalize_person_name($name);
            if ($norm === '') {
                continue;
            }
            $key = function_exists('mb_strtolower')
                ? mb_strtolower($norm, 'UTF-8')
                : strtolower($norm);
            if (isset($keys[$key])) {
                continue;
            }
            $keys[$key] = true;
            $names[] = $norm;
        }
        if (count($names) < 2) {
            continue;
        }
        sort($names, SORT_STRING);
        $sig = implode('|', $names);
        if (isset($seenGroups[$sig])) {
            continue;
        }
        $seenGroups[$sig] = true;
        $out[] = $names;
    }
    return $out;
}

function legion_board_families_save($coachSlug, array $families) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $data = array(
        'coach' => $coachSlug,
        'families' => legion_board_families_normalize($families),
        'updatedAt' => time(),
    );
    storage_write_json(legion_board_families_path($coachSlug), $data);
    return $data;
}

/**
 * Атомарно добавить группу к сохранённым семьям (load → merge → save).
 * $names — список ФИО (минимум 2 после normalize).
 */
function legion_board_families_add($coachSlug, array $names) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $normalizedNew = legion_board_families_normalize(array($names));
    if (!$normalizedNew) {
        throw new InvalidArgumentException('Нужно минимум двое детей для семейного абонемента');
    }
    $current = legion_board_families_load($coachSlug);
    $merged = $current['families'];
    $merged[] = $normalizedNew[0];
    return legion_board_families_save($coachSlug, $merged);
}

/**
 * Атомарно удалить группу по индексу в нормализованном списке.
 */
function legion_board_families_remove($coachSlug, $index) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $index = (int) $index;
    $current = legion_board_families_load($coachSlug);
    $families = $current['families'];
    if ($index < 0 || $index >= count($families)) {
        throw new InvalidArgumentException('Связка не найдена');
    }
    array_splice($families, $index, 1);
    return legion_board_families_save($coachSlug, $families);
}

function legion_board_attendance_people($coachSlug, $date = null, $slot = null) {
    $attendance = legion_board_attendance_for_date($coachSlug, $date);
    $slotFilter = $slot === null ? null : legion_board_normalize_slot($slot);
    $people = array();
    foreach ($attendance['groups'] as $group) {
        if ($slotFilter !== null && (int) $group['slot'] !== $slotFilter) {
            continue;
        }
        foreach ($group['athletes'] as $row) {
            $people[] = array(
                'name' => isset($row['name']) ? (string) $row['name'] : '',
                'slot' => (int) $group['slot'],
                'slotLabel' => $group['label'],
                'checkedInAt' => isset($row['checkedInAt']) ? (int) $row['checkedInAt'] : 0,
                'key' => isset($row['key']) ? (string) $row['key'] : '',
            );
        }
    }
    return array(
        'attendance' => $attendance,
        'people' => $people,
        'date' => isset($attendance['date']) ? (string) $attendance['date'] : legion_board_normalize_date($date),
    );
}

function legion_board_attendance_archive_path($coachSlug) {
    return legion_board_data_dir() . '/' . $coachSlug . '_attendance.json';
}

function legion_board_attendance_archive_append($coachSlug, array $payload) {
    $path = legion_board_attendance_archive_path($coachSlug);
    $data = array('coach' => $coachSlug, 'exports' => array());
    if (is_file($path)) {
        $raw = file_get_contents($path);
        $decoded = json_decode($raw !== false ? $raw : '', true);
        if (is_array($decoded) && isset($decoded['exports']) && is_array($decoded['exports'])) {
            $data = $decoded;
        }
    }
    $data['exports'][] = $payload;
    if (count($data['exports']) > 365) {
        $data['exports'] = array_slice($data['exports'], -365);
    }
    storage_write_json($path, $data);
}

function legion_board_attendance_store_export_meta($coachSlug, $date, array $exportMeta) {
    $date = legion_board_normalize_date($date);
    $today = legion_board_today();
    if ($date === $today) {
        $state = legion_board_load($coachSlug);
        $state['attendanceExport'] = $exportMeta;
        legion_board_save($coachSlug, $state);
        legion_board_attendance_day_put(
            $coachSlug,
            $date,
            isset($state['attendance']) && is_array($state['attendance']) ? $state['attendance'] : array(),
            $exportMeta
        );
        return;
    }
    $days = legion_board_attendance_days_load($coachSlug);
    $prev = isset($days['days'][$date]) && is_array($days['days'][$date])
        ? $days['days'][$date]
        : array();
    $attRaw = isset($prev['attendance']) && is_array($prev['attendance'])
        ? $prev['attendance']
        : array();
    legion_board_attendance_day_put($coachSlug, $date, $attRaw, $exportMeta);
}

/**
 * Превью заноса: Apps Script смотрит абонементы / уже отмеченных.
 */
function legion_board_preview_attendance($coachSlug, $date = null, $slot = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $date = legion_board_normalize_date($date === null ? legion_board_today() : $date);
    $pack = legion_board_attendance_people($coachSlug, $date, $slot);
    $people = $pack['people'];
    if (!$people) {
        throw new InvalidArgumentException('Список посещаемости пуст — некого заносить');
    }

    $families = legion_board_families_load($coachSlug);
    $payload = array(
        'action' => 'preview',
        'coach' => $coachSlug,
        'date' => $date,
        'timezone' => LEGION_BOARD_TZ,
        'slot' => $slot === null ? null : legion_board_normalize_slot($slot),
        'count' => count($people),
        'athletes' => $people,
        'families' => $families['families'],
    );

    $resp = legion_board_sheets_request($payload);
    if (!$resp['ok']) {
        throw new RuntimeException($resp['message']);
    }

    $data = is_array($resp['data']) ? $resp['data'] : array();
    return array(
        'date' => $date,
        'athletes' => $people,
        'families' => $families['families'],
        'sheetsConfigured' => true,
        'message' => $resp['message'],
        'preview' => $data,
        'results' => isset($data['results']) && is_array($data['results']) ? $data['results'] : array(),
        'attendance' => $pack['attendance'],
    );
}

/**
 * Занос посещаемости в Google Sheets (Apps Script webhook).
 * Доступ уже проверен сессией тренера (legion_coach_require_auth_json).
 * $marks — [{name, mark}].
 */
function legion_board_export_attendance($coachSlug, $slot = null, $date = null, $marks = null) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);

    $date = legion_board_normalize_date($date === null ? legion_board_today() : $date);
    $slotFilter = $slot === null ? null : legion_board_normalize_slot($slot);
    $pack = legion_board_attendance_people($coachSlug, $date, $slotFilter);
    $people = $pack['people'];

    if (!$people) {
        throw new InvalidArgumentException('Список посещаемости пуст — некого заносить');
    }

    $families = legion_board_families_load($coachSlug);
    $normalizedMarks = legion_board_normalize_export_marks($marks, $people);

    $payload = array(
        'action' => 'export',
        'coach' => $coachSlug,
        'date' => $date,
        'timezone' => LEGION_BOARD_TZ,
        'slot' => $slotFilter,
        'count' => count($people),
        'athletes' => $people,
        'families' => $families['families'],
        'marks' => $normalizedMarks,
        'exportedAt' => time(),
    );

    $sheetsOk = false;
    $sheetsMessage = 'Сохранено локально. Webhook Google Sheets не настроен (api/board_sheets.php).';
    $sheetsResults = array();
    if (legion_board_sheets_webhook_url() !== '') {
        if (!$normalizedMarks) {
            throw new InvalidArgumentException('Нет отметок для заноса — выберите оплату или дождитесь превью абонемента');
        }
        $resp = legion_board_sheets_request($payload);
        $sheetsOk = !empty($resp['ok']);
        $sheetsMessage = $resp['message'];
        if (is_array($resp['data']) && isset($resp['data']['results']) && is_array($resp['data']['results'])) {
            $sheetsResults = $resp['data']['results'];
        }
        if (!$sheetsOk) {
            // локальный архив всё равно сохраняем ниже, но UI видит ошибку
            $sheetsMessage = $resp['message'];
        }
    }

    $exportMeta = array(
        'at' => time(),
        'date' => $date,
        'slot' => $slotFilter,
        'count' => count($normalizedMarks ? $normalizedMarks : $people),
        'sheetsOk' => $sheetsOk,
        'message' => $sheetsMessage,
    );

    legion_board_attendance_store_export_meta($coachSlug, $date, $exportMeta);

    $archiveRow = $payload;
    $archiveRow['sheetsOk'] = $sheetsOk;
    $archiveRow['message'] = $sheetsMessage;
    $archiveRow['results'] = $sheetsResults;
    legion_board_attendance_archive_append($coachSlug, $archiveRow);

    return array(
        'export' => $exportMeta,
        'attendance' => legion_board_attendance_for_date($coachSlug, $date),
        'athletes' => $people,
        'marks' => $normalizedMarks,
        'results' => $sheetsResults,
        'families' => $families['families'],
    );
}

function legion_board_normalize_export_marks($marks, array $people) {
    if (!is_array($marks)) {
        return array();
    }
    $allowed = array();
    foreach ($people as $row) {
        $name = isset($row['name']) ? legion_normalize_person_name($row['name']) : '';
        if ($name !== '') {
            $allowed[$name] = true;
        }
    }
    $out = array();
    foreach ($marks as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = legion_normalize_person_name(isset($row['name']) ? $row['name'] : '');
        $mark = trim((string) (isset($row['mark']) ? $row['mark'] : ''));
        if ($name === '' || $mark === '' || empty($allowed[$name])) {
            continue;
        }
        $out[] = array('name' => $name, 'mark' => $mark);
    }
    return $out;
}

function legion_board_group_places(array $athletes) {
    $copy = $athletes;
    legion_rating_calculate_all($copy);
    return legion_board_places_from_rated($copy);
}

function legion_board_places_from_rated(array $ratedAthletes) {
    $sorted = legion_rating_sort_by_total($ratedAthletes);
    $places = array();
    foreach ($sorted as $i => $row) {
        $key = legion_board_athlete_key($row);
        $places[$key] = $i + 1;
    }
    return $places;
}

/** Имя (второе слово ФИО) для подписей на ТВ. */
function legion_board_person_first_name($fullName) {
    $parts = preg_split('/\s+/u', trim((string) $fullName), -1, PREG_SPLIT_NO_EMPTY);
    if (!$parts) {
        return '';
    }
    $raw = count($parts) >= 2 ? $parts[1] : $parts[0];
    if (function_exists('mb_convert_case')) {
        return mb_convert_case($raw, MB_CASE_TITLE, 'UTF-8');
    }
    return $raw;
}

/** Грубая винительная для имён на -а/-я (Дима→Диму). */
function legion_board_accusative_first_name($firstName) {
    $name = trim((string) $firstName);
    if ($name === '') {
        return '';
    }
    if (preg_match('/а$/u', $name)) {
        return preg_replace('/а$/u', 'у', $name);
    }
    if (preg_match('/я$/u', $name)) {
        return preg_replace('/я$/u', 'ю', $name);
    }
    return $name;
}

function legion_board_focus_exercise_meta($key) {
    $map = array(
        'push' => array('label' => 'отжимания', 'unit' => ''),
        'pull' => array('label' => 'подтягивания', 'unit' => ''),
        'hang' => array('label' => 'вис', 'unit' => 'сек'),
        'burpee' => array('label' => 'бёрпи', 'unit' => ''),
        'crunch' => array('label' => 'скручивания', 'unit' => ''),
        'jump' => array('label' => 'прыжок', 'unit' => 'см'),
    );
    return isset($map[$key]) ? $map[$key] : array('label' => $key, 'unit' => '');
}

function legion_board_format_focus_need($need) {
    $need = (float) $need;
    if ($need <= 0) {
        $need = 1;
    }
    if (abs($need - round($need)) < 0.05) {
        return (string) (int) round($need);
    }
    return rtrim(rtrim(number_format($need, 1, '.', ''), '0'), '.');
}

/**
 * Сильная / слабая сторона по местам в 6 тестах + «сколько до места выше».
 *
 * @param array $ratedAthletes атлеты после legion_rating_calculate_all
 * @param array $athlete один атлет из того же набора
 */
function legion_board_athlete_focus(array $ratedAthletes, array $athlete) {
    $keys = legion_pilot_exercise_keys();
    $myKey = legion_board_athlete_key($athlete);
    $scored = array();

    foreach ($keys as $ex) {
        $value = isset($athlete[$ex]) ? (float) $athlete[$ex] : 0;
        $rank = isset($athlete[$ex . '_rank']) ? (int) $athlete[$ex . '_rank'] : 0;
        if ($value <= 0 || $rank <= 0) {
            continue;
        }

        $ahead = null;
        $aheadVal = null;
        $behindVal = null;
        foreach ($ratedAthletes as $other) {
            if (!is_array($other)) {
                continue;
            }
            if (legion_board_athlete_key($other) === $myKey) {
                continue;
            }
            $oval = isset($other[$ex]) ? (float) $other[$ex] : 0;
            if ($oval <= 0) {
                continue;
            }
            if ($oval > $value && ($aheadVal === null || $oval < $aheadVal)) {
                $aheadVal = $oval;
                $ahead = $other;
            }
            if ($oval < $value && ($behindVal === null || $oval > $behindVal)) {
                $behindVal = $oval;
            }
        }

        $need = null;
        if ($aheadVal !== null) {
            $need = round($aheadVal - $value, 1);
            if ($need <= 0) {
                $need = 1;
            }
        }
        $margin = $behindVal !== null ? round($value - $behindVal, 1) : null;
        $meta = legion_board_focus_exercise_meta($ex);
        $scored[] = array(
            'key' => $ex,
            'label' => $meta['label'],
            'unit' => $meta['unit'],
            'place' => $rank,
            'value' => $value,
            'need' => $need,
            'margin' => $margin,
            'rivalName' => $ahead && !empty($ahead['name']) ? (string) $ahead['name'] : '',
        );
    }

    if (!$scored) {
        return null;
    }

    usort($scored, function ($a, $b) {
        if ($a['place'] !== $b['place']) {
            return $a['place'] - $b['place'];
        }
        $am = $a['margin'] === null ? -1 : (float) $a['margin'];
        $bm = $b['margin'] === null ? -1 : (float) $b['margin'];
        if ($am !== $bm) {
            return ($am < $bm) ? 1 : -1;
        }
        return 0;
    });
    $strongRow = $scored[0];

    $weakRow = null;
    if (count($scored) >= 2) {
        $weakSorted = $scored;
        usort($weakSorted, function ($a, $b) {
            if ($a['place'] !== $b['place']) {
                return $b['place'] - $a['place'];
            }
            $an = $a['need'] === null ? -1 : (float) $a['need'];
            $bn = $b['need'] === null ? -1 : (float) $b['need'];
            if ($an !== $bn) {
                return ($an < $bn) ? 1 : -1;
            }
            return 0;
        });
        $weakRow = $weakSorted[0];
        if ($weakRow['key'] === $strongRow['key']) {
            $weakRow = null;
        }
    }

    $strong = array(
        'key' => $strongRow['key'],
        'label' => $strongRow['label'],
        'place' => (int) $strongRow['place'],
    );

    $weak = null;
    if ($weakRow) {
        $action = '';
        if ($weakRow['need'] !== null && $weakRow['rivalName'] !== '') {
            $needStr = legion_board_format_focus_need($weakRow['need']);
            $unit = $weakRow['unit'] !== '' ? (' ' . $weakRow['unit']) : '';
            $rivalFirst = legion_board_person_first_name($weakRow['rivalName']);
            $rivalAcc = legion_board_accusative_first_name($rivalFirst);
            $action = '+' . $needStr . $unit . ', чтобы обойти ' . $rivalAcc;
        } elseif ($weakRow['place'] === 1) {
            $action = 'лидер — держи результат';
        } else {
            $action = 'подтяни результат в диагностике';
        }
        $weak = array(
            'key' => $weakRow['key'],
            'label' => $weakRow['label'],
            'place' => (int) $weakRow['place'],
            'action' => $action,
        );
    }

    return array(
        'firstName' => legion_board_person_first_name(isset($athlete['name']) ? $athlete['name'] : ''),
        'strong' => $strong,
        'weak' => $weak,
    );
}

function legion_board_find_athlete(array $athletes, $athleteKey = '', $name = '') {
    $athleteKey = trim((string) $athleteKey);
    $nameNorm = legion_normalize_person_name($name);
    foreach ($athletes as $row) {
        if (!is_array($row) || empty($row['name'])) {
            continue;
        }
        $key = legion_board_athlete_key($row);
        if ($athleteKey !== '' && $key === $athleteKey) {
            return $row;
        }
        if ($nameNorm !== '' && legion_normalize_person_name($row['name']) === $nameNorm) {
            return $row;
        }
    }
    return null;
}

function legion_board_build_public_state($coachSlug) {
    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    $board = legion_board_load($coachSlug);
    $session = legion_board_session_info($board);
    $activeSlot = isset($session['displaySlot']) ? $session['displaySlot'] : $session['activeSlot'];
    $athleteSlots = isset($board['athleteSlots']) && is_array($board['athleteSlots'])
        ? $board['athleteSlots']
        : array();

    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) && is_array($dataset['athletes']) ? $dataset['athletes'] : array();
    $ratedAthletes = $athletes;
    legion_rating_calculate_all($ratedAthletes);
    $places = legion_board_places_from_rated($ratedAthletes);
    $ratedByKey = array();
    foreach ($ratedAthletes as $ratedRow) {
        if (!is_array($ratedRow)) {
            continue;
        }
        $ratedByKey[legion_board_athlete_key($ratedRow)] = $ratedRow;
    }
    $meta = legion_coach_meta($coachSlug);

    $roster = array();
    foreach ($athletes as $row) {
        $key = legion_board_athlete_key($row);
        $marks = isset($row['rankMarks']) && is_array($row['rankMarks'])
            ? $row['rankMarks']
            : legion_pilot_athlete_marks($row);
        $clubRank = legion_dossier_club_rank($marks);
        $photo = legion_pilot_resolve_photo_url(
            isset($row['name']) ? $row['name'] : '',
            isset($row['photo']) ? $row['photo'] : '',
            $coachSlug
        );
        $results = array();
        foreach (legion_pilot_exercise_keys() as $ex) {
            $results[$ex] = isset($row[$ex]) && is_numeric($row[$ex]) ? (float) $row[$ex] : 0;
        }

        $homeSlot = isset($athleteSlots[$key]) ? legion_board_normalize_slot($athleteSlots[$key]) : null;
        $presentRow = isset($board['present'][$key]) && is_array($board['present'][$key])
            ? $board['present'][$key]
            : null;
        $presentSlot = null;
        if ($presentRow && isset($presentRow['slot'])) {
            $presentSlot = legion_board_normalize_slot($presentRow['slot']);
        }
        $isPresentAny = $presentRow !== null;
        $isPresentSession = $isPresentAny
            && $activeSlot !== null
            && $presentSlot !== null
            && $presentSlot === $activeSlot;

        $inSessionList = $activeSlot === null
            || $homeSlot === null
            || $homeSlot === $activeSlot
            || $isPresentSession;

        $rated = isset($ratedByKey[$key]) ? $ratedByKey[$key] : $row;
        $focus = legion_board_athlete_focus($ratedAthletes, $rated);

        $roster[] = array(
            'key' => $key,
            'id' => isset($row['id']) ? (int) $row['id'] : 0,
            'name' => $row['name'],
            'photo' => $photo,
            'hasPhoto' => !empty($row['hasPhoto']),
            'avatarIndex' => isset($row['avatarIndex']) ? (int) $row['avatarIndex'] : legion_pilot_default_avatar_index($row['name']),
            'place' => isset($places[$key]) ? (int) $places[$key] : null,
            'rankName' => $clubRank['rankName'],
            'league' => (int) $clubRank['league'],
            'leagueLabel' => $clubRank['leagueLabel'],
            'rankProgress' => array(
                'completed' => (int) $clubRank['completed'],
                'total' => (int) $clubRank['total'],
                'league' => (int) $clubRank['league'],
                'leagueLabel' => $clubRank['leagueLabel'],
                'rankName' => $clubRank['rankName'],
            ),
            'rankMarks' => $marks,
            'results' => $results,
            'focus' => $focus,
            'homeSlot' => $homeSlot,
            'inSession' => $inSessionList,
            'present' => $isPresentAny,
            'presentInSession' => $isPresentSession,
            'presentSlot' => $presentSlot,
            'checkedInAt' => $isPresentAny && isset($presentRow['checkedInAt'])
                ? (int) $presentRow['checkedInAt']
                : null,
        );
    }

    usort($roster, function ($a, $b) {
        $ap = $a['place'] === null ? 9999 : (int) $a['place'];
        $bp = $b['place'] === null ? 9999 : (int) $b['place'];
        if ($ap !== $bp) {
            return $ap - $bp;
        }
        return strcmp($a['name'], $b['name']);
    });

    $sessionRoster = array();
    $presentRows = array();
    foreach ($roster as $row) {
        if (!empty($row['inSession'])) {
            $sessionRoster[] = $row;
        }
        if (!empty($row['presentInSession'])) {
            $presentRows[] = $row;
        }
    }

    $plansData = legion_board_plans_load($coachSlug);
    $activePlan = legion_board_active_plan($coachSlug);
    $planText = $activePlan ? (string) $activePlan['text'] : (string) $board['planText'];
    $planUpdatedAt = $activePlan
        ? (int) $activePlan['updatedAt']
        : (int) $board['planUpdatedAt'];

    return array(
        'coach' => $meta,
        'date' => $board['date'],
        'planText' => $planText,
        'planUpdatedAt' => $planUpdatedAt,
        'activePlan' => $activePlan,
        'activePlanId' => isset($plansData['activePlanId']) ? (string) $plansData['activePlanId'] : '',
        'plans' => isset($plansData['plans']) ? array_values($plansData['plans']) : array(),
        'session' => $session,
        'presentCount' => count($presentRows),
        'present' => $presentRows,
        'roster' => $sessionRoster,
        'rosterAll' => $roster,
        'attendance' => legion_board_attendance_groups($board),
        'events' => array_values($board['events']),
        'exercises' => legion_exercises_config(),
        'rankLeagues' => legion_rank_leagues_config(),
        'serverTime' => time(),
    );
}

function legion_board_notify_result($coachSlug, $name, $exercise, $value, $athleteId = 0) {
    try {
        $coachSlug = legion_board_assert_trial_coach($coachSlug);
    } catch (Exception $e) {
        return;
    }
    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) ? $dataset['athletes'] : array();
    $athlete = legion_board_find_athlete($athletes, $athleteId ? ('id:' . (int) $athleteId) : '', $name);
    if (!$athlete) {
        return;
    }
    $key = legion_board_athlete_key($athlete);
    $board = legion_board_load($coachSlug);
    if (!isset($board['present'][$key])) {
        return;
    }
    $marks = legion_pilot_athlete_marks($athlete);
    $clubRank = legion_dossier_club_rank($marks);
    $places = legion_board_group_places($athletes);
    $labels = array();
    foreach (legion_exercises_config() as $ex) {
        $labels[$ex['key']] = $ex['label'];
    }
    legion_board_push_event($coachSlug, array(
        'type' => 'result',
        'athleteKey' => $key,
        'name' => $athlete['name'],
        'photo' => isset($athlete['photo']) ? $athlete['photo'] : legion_pilot_default_avatar_url($athlete['name']),
        'payload' => array(
            'exercise' => (string) $exercise,
            'exerciseLabel' => isset($labels[$exercise]) ? $labels[$exercise] : (string) $exercise,
            'value' => is_numeric($value) ? (float) $value : 0,
            'place' => isset($places[$key]) ? (int) $places[$key] : null,
            'rankName' => $clubRank['rankName'],
            'rankProgress' => array(
                'completed' => (int) $clubRank['completed'],
                'total' => (int) $clubRank['total'],
            ),
        ),
    ));
}

function legion_board_notify_rank($coachSlug, $name, $markIndex, $value, $athleteId = 0) {
    try {
        $coachSlug = legion_board_assert_trial_coach($coachSlug);
    } catch (Exception $e) {
        return;
    }
    if (!(int) $value) {
        return;
    }
    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) ? $dataset['athletes'] : array();
    $athlete = legion_board_find_athlete($athletes, $athleteId ? ('id:' . (int) $athleteId) : '', $name);
    if (!$athlete) {
        return;
    }
    $key = legion_board_athlete_key($athlete);
    $board = legion_board_load($coachSlug);
    if (!isset($board['present'][$key])) {
        return;
    }
    $marks = legion_pilot_athlete_marks($athlete);
    $clubRank = legion_dossier_club_rank($marks);
    $places = legion_board_group_places($athletes);
    legion_board_push_event($coachSlug, array(
        'type' => 'rank',
        'athleteKey' => $key,
        'name' => $athlete['name'],
        'photo' => isset($athlete['photo']) ? $athlete['photo'] : legion_pilot_default_avatar_url($athlete['name']),
        'payload' => array(
            'markIndex' => (int) $markIndex,
            'place' => isset($places[$key]) ? (int) $places[$key] : null,
            'rankName' => $clubRank['rankName'],
            'league' => (int) $clubRank['league'],
            'leagueLabel' => $clubRank['leagueLabel'],
            'rankProgress' => array(
                'completed' => (int) $clubRank['completed'],
                'total' => (int) $clubRank['total'],
                'league' => (int) $clubRank['league'],
            ),
        ),
    ));
}
