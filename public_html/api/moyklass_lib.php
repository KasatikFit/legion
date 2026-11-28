<?php
/**
 * Клиент API МойКласс для board (Касаткин).
 * Auth: apiKey → POST /v1/company/auth/getToken → x-access-token.
 */

require_once __DIR__ . '/ranks_lib.php';

/** ID менеджера продаж по умолчанию — Камила Марьина. */
function legion_moyklass_default_manager_id() {
    return 201865;
}

/** Имя менеджера продаж по умолчанию. */
function legion_moyklass_default_manager_name() {
    return 'Камила Марьина';
}

/**
 * managerId для продажи/заноса: opts → конфиг → Камила.
 */
function legion_moyklass_sale_manager_id(array $opts = array()) {
    if (!empty($opts['managerId'])) {
        $mid = (int) $opts['managerId'];
        if ($mid > 0) {
            return $mid;
        }
    }
    $cfg = legion_moyklass_config();
    if (!empty($cfg['managerIds'][0])) {
        return (int) $cfg['managerIds'][0];
    }
    return legion_moyklass_default_manager_id();
}

function legion_moyklass_config() {
    $cfg = array(
        'apiKey' => '',
        'baseUrl' => 'https://api.moyklass.com',
        'coachSlug' => 'kasatkin',
        'classId' => 577345,
        // Менеджер продаж: Камила Марьина (не тренер группы)
        'managerIds' => array(legion_moyklass_default_manager_id()),
        // Совместимость: все слоты → одна группа 19:00
        'classIdsBySlot' => array(17 => 577345, 18 => 577345, 19 => 577345),
        'userMap' => array(),
        // Тип оплаты (Наличные и т.п.) для POST /payments; 0 = взять с API
        'paymentTypeId' => 0,
    );
    $path = __DIR__ . '/moyklass.php';
    if (is_file($path)) {
        $loaded = require $path;
        if (is_array($loaded)) {
            if (!empty($loaded['apiKey'])) {
                $cfg['apiKey'] = trim((string) $loaded['apiKey']);
            }
            if (!empty($loaded['baseUrl'])) {
                $cfg['baseUrl'] = rtrim(trim((string) $loaded['baseUrl']), '/');
            }
            if (!empty($loaded['coachSlug'])) {
                $cfg['coachSlug'] = preg_replace('/[^a-z0-9_-]/i', '', (string) $loaded['coachSlug']);
            }
            if (isset($loaded['classId'])) {
                $cfg['classId'] = (int) $loaded['classId'];
            }
            if (isset($loaded['managerIds']) && is_array($loaded['managerIds'])) {
                $ids = array();
                foreach ($loaded['managerIds'] as $mid) {
                    $mid = (int) $mid;
                    if ($mid > 0) {
                        $ids[] = $mid;
                    }
                }
                // Пустой массив в moyklass.php не сбрасывает дефолт (Камила)
                if (count($ids)) {
                    $cfg['managerIds'] = $ids;
                }
            }
            if (isset($loaded['classIdsBySlot']) && is_array($loaded['classIdsBySlot'])) {
                foreach (array(17, 18, 19) as $slot) {
                    if (isset($loaded['classIdsBySlot'][$slot])) {
                        $cfg['classIdsBySlot'][$slot] = (int) $loaded['classIdsBySlot'][$slot];
                    } elseif (isset($loaded['classIdsBySlot'][(string) $slot])) {
                        $cfg['classIdsBySlot'][$slot] = (int) $loaded['classIdsBySlot'][(string) $slot];
                    }
                }
            }
            if (isset($loaded['userMap']) && is_array($loaded['userMap'])) {
                $map = array();
                foreach ($loaded['userMap'] as $name => $uid) {
                    $nk = legion_normalize_person_name((string) $name);
                    if ($nk !== '') {
                        $map[$nk] = (int) $uid;
                    }
                }
                $cfg['userMap'] = $map;
            }
            if (!empty($loaded['paymentTypeId'])) {
                $cfg['paymentTypeId'] = (int) $loaded['paymentTypeId'];
            }
        }
    }
    // Переопределение classId из data/moyklass_slots.json
    $slotsPath = __DIR__ . '/data/moyklass_slots.json';
    if (is_file($slotsPath)) {
        $slotsRaw = @file_get_contents($slotsPath);
        $slotsData = json_decode((string) $slotsRaw, true);
        if (is_array($slotsData)) {
            if (!empty($slotsData['classId'])) {
                $cfg['classId'] = (int) $slotsData['classId'];
            }
            foreach (array(17, 18, 19) as $slot) {
                if (isset($slotsData[$slot]) && (int) $slotsData[$slot] > 0) {
                    $cfg['classIdsBySlot'][$slot] = (int) $slotsData[$slot];
                } elseif (isset($slotsData[(string) $slot]) && (int) $slotsData[(string) $slot] > 0) {
                    $cfg['classIdsBySlot'][$slot] = (int) $slotsData[(string) $slot];
                }
            }
        }
    }
    // Переопределение managerIds из data/moyklass_managers.json
    $mgrPath = __DIR__ . '/data/moyklass_managers.json';
    if (is_file($mgrPath)) {
        $mgrRaw = @file_get_contents($mgrPath);
        $mgrData = json_decode((string) $mgrRaw, true);
        if (is_array($mgrData)) {
            $ids = array();
            $list = isset($mgrData['managerIds']) && is_array($mgrData['managerIds'])
                ? $mgrData['managerIds']
                : $mgrData;
            foreach ($list as $mid) {
                $mid = (int) $mid;
                if ($mid > 0) {
                    $ids[] = $mid;
                }
            }
            if (count($ids)) {
                $cfg['managerIds'] = $ids;
            }
        }
    }
    // Одна группа Касаткина: classId → все слоты 17/18/19
    $primary = (int) $cfg['classId'];
    if ($primary <= 0) {
        foreach (array(19, 18, 17) as $slot) {
            if (!empty($cfg['classIdsBySlot'][$slot])) {
                $primary = (int) $cfg['classIdsBySlot'][$slot];
                break;
            }
        }
        $cfg['classId'] = $primary;
    }
    if ($primary > 0) {
        $cfg['classIdsBySlot'] = array(17 => $primary, 18 => $primary, 19 => $primary);
    }
    return $cfg;
}

/** Целевой classId группы Касаткина (19:00) — legacy / fallback. */
function legion_moyklass_primary_class_id() {
    $cfg = legion_moyklass_config();
    return isset($cfg['classId']) ? (int) $cfg['classId'] : 0;
}

/** Настройки MK по тренеру: classId группы для отметок. */
function legion_moyklass_coach_settings_path() {
    return __DIR__ . '/data/moyklass_coach_settings.json';
}

function legion_moyklass_coach_settings_load() {
    $path = legion_moyklass_coach_settings_path();
    $out = array();
    if (is_file($path)) {
        $raw = @file_get_contents($path);
        $data = json_decode((string) $raw, true);
        if (is_array($data)) {
            foreach ($data as $slug => $row) {
                if (!is_string($slug) || $slug === '' || !is_array($row)) {
                    continue;
                }
                $out[$slug] = array(
                    'classId' => isset($row['classId']) ? (int) $row['classId'] : 0,
                );
            }
        }
    }
    // Миграция: у trial-тренера подставляем текущий primary classId, если ещё нет
    $trial = function_exists('legion_board_trial_coach') ? legion_board_trial_coach() : 'kasatkin';
    $primary = legion_moyklass_primary_class_id();
    if ($trial !== '' && $primary > 0 && (empty($out[$trial]['classId']))) {
        $out[$trial] = array('classId' => $primary);
    }
    return $out;
}

function legion_moyklass_coach_settings_save(array $settings) {
    $clean = array();
    foreach ($settings as $slug => $row) {
        $slug = trim((string) $slug);
        if ($slug === '' || !is_array($row)) {
            continue;
        }
        $clean[$slug] = array(
            'classId' => isset($row['classId']) ? (int) $row['classId'] : 0,
        );
    }
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents(
        legion_moyklass_coach_settings_path(),
        json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)
    );
    return $clean;
}

/** classId группы MK для тренера (ручная привязка в админке). */
function legion_moyklass_coach_class_id($coachSlug) {
    $coachSlug = trim((string) $coachSlug);
    $settings = legion_moyklass_coach_settings_load();
    if ($coachSlug !== '' && !empty($settings[$coachSlug]['classId'])) {
        return (int) $settings[$coachSlug]['classId'];
    }
    $trial = function_exists('legion_board_trial_coach') ? legion_board_trial_coach() : 'kasatkin';
    if ($coachSlug === '' || $coachSlug === $trial) {
        return legion_moyklass_primary_class_id();
    }
    return 0;
}

function legion_moyklass_save_coach_class_id($coachSlug, $classId) {
    $coachSlug = trim((string) $coachSlug);
    $classId = (int) $classId;
    if ($coachSlug === '') {
        throw new InvalidArgumentException('Нужен slug тренера');
    }
    if ($classId < 0) {
        $classId = 0;
    }
    $settings = legion_moyklass_coach_settings_load();
    $settings[$coachSlug] = array('classId' => $classId);
    legion_moyklass_coach_settings_save($settings);
    // Для trial-тренера дублируем в legacy slots, чтобы старые пути не ломались
    if (function_exists('legion_board_trial_coach') && $coachSlug === legion_board_trial_coach() && $classId > 0) {
        legion_moyklass_save_slot_map(array('classId' => $classId));
    }
    return array('slug' => $coachSlug, 'classId' => $classId);
}

/** Карточка ученика по ID (для ручной связки). */
function legion_moyklass_get_user($userId) {
    $userId = (int) $userId;
    if ($userId <= 0) {
        throw new InvalidArgumentException('Нужен userId');
    }
    try {
        $resp = legion_moyklass_request('GET', '/v1/company/users/' . $userId);
        if (is_array($resp) && (!empty($resp['id']) || !empty($resp['userId']) || !empty($resp['name']))) {
            $id = isset($resp['id']) ? (int) $resp['id'] : (isset($resp['userId']) ? (int) $resp['userId'] : $userId);
            $name = isset($resp['name']) ? trim((string) $resp['name']) : '';
            return array(
                'id' => $id > 0 ? $id : $userId,
                'name' => $name,
                'fullName' => $name !== '' ? $name : ('#' . $userId),
            );
        }
    } catch (Exception $e) {
        // fallback ниже
    }
    $list = legion_moyklass_list_users(array('userId' => $userId));
    foreach ($list as $u) {
        if (!is_array($u)) {
            continue;
        }
        $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
        if ($id !== $userId) {
            continue;
        }
        $name = isset($u['name']) ? trim((string) $u['name']) : '';
        return array(
            'id' => $id,
            'name' => $name,
            'fullName' => $name !== '' ? $name : ('#' . $id),
        );
    }
    throw new RuntimeException('Ученик #' . $userId . ' не найден в МойКласс');
}

function legion_moyklass_save_manager_ids(array $managerIds) {
    $ids = array();
    foreach ($managerIds as $mid) {
        $mid = (int) $mid;
        if ($mid > 0) {
            $ids[] = $mid;
        }
    }
    $ids = array_values(array_unique($ids));
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $path = $dir . '/moyklass_managers.json';
    @file_put_contents($path, json_encode(array(
        'managerIds' => $ids,
        'savedAt' => date('c'),
    ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    return $ids;
}

function legion_moyklass_save_slot_map(array $slots) {
    // Принимаем либо {classId}, либо старый формат {17,18,19} — берём 19 / любой >0
    $classId = 0;
    if (isset($slots['classId'])) {
        $classId = (int) $slots['classId'];
    }
    if ($classId <= 0) {
        foreach (array(19, 18, 17) as $slot) {
            if (isset($slots[$slot]) && (int) $slots[$slot] > 0) {
                $classId = (int) $slots[$slot];
                break;
            }
            if (isset($slots[(string) $slot]) && (int) $slots[(string) $slot] > 0) {
                $classId = (int) $slots[(string) $slot];
                break;
            }
        }
    }
    $out = array(
        'classId' => $classId,
        17 => $classId,
        18 => $classId,
        19 => $classId,
    );
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $path = $dir . '/moyklass_slots.json';
    @file_put_contents($path, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    return $out;
}

function legion_moyklass_class_belongs_to_coach(array $classRow, array $managerIds) {
    if (!count($managerIds)) {
        return true;
    }
    $ids = array();
    if (isset($classRow['managerIds']) && is_array($classRow['managerIds'])) {
        foreach ($classRow['managerIds'] as $mid) {
            $ids[] = (int) $mid;
        }
    }
    if (isset($classRow['managerId'])) {
        $ids[] = (int) $classRow['managerId'];
    }
    foreach ($managerIds as $want) {
        if (in_array((int) $want, $ids, true)) {
            return true;
        }
    }
    return false;
}

function legion_moyklass_configured() {
    $cfg = legion_moyklass_config();
    return $cfg['apiKey'] !== '';
}

function legion_moyklass_token_cache_path() {
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir . '/moyklass_token.json';
}

function legion_moyklass_load_token_cache() {
    $path = legion_moyklass_token_cache_path();
    if (!is_file($path)) {
        return null;
    }
    $raw = @file_get_contents($path);
    if ($raw === false || $raw === '') {
        return null;
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}

function legion_moyklass_save_token_cache(array $data) {
    $path = legion_moyklass_token_cache_path();
    @file_put_contents($path, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
}

function legion_moyklass_get_access_token($force = false) {
    $cfg = legion_moyklass_config();
    if ($cfg['apiKey'] === '') {
        throw new RuntimeException('МойКласс не настроен: скопируйте api/moyklass.example.php → api/moyklass.php и вставьте apiKey');
    }

    if (!$force) {
        $cache = legion_moyklass_load_token_cache();
        if (is_array($cache) && !empty($cache['accessToken'])) {
            $expires = isset($cache['expiresAt']) ? strtotime((string) $cache['expiresAt']) : 0;
            if ($expires > time() + 120) {
                return (string) $cache['accessToken'];
            }
            // Попробовать refresh
            if ($expires > time() - 3600) {
                try {
                    return legion_moyklass_refresh_token((string) $cache['accessToken']);
                } catch (Exception $e) {
                    // fall through to getToken
                }
            }
        }
    }

    $resp = legion_moyklass_http(
        'POST',
        '/v1/company/auth/getToken',
        array('apiKey' => $cfg['apiKey']),
        null
    );
    if (empty($resp['accessToken'])) {
        throw new RuntimeException('МойКласс: getToken не вернул accessToken');
    }
    legion_moyklass_save_token_cache(array(
        'accessToken' => (string) $resp['accessToken'],
        'expiresAt' => isset($resp['expiresAt']) ? (string) $resp['expiresAt'] : '',
        'savedAt' => date('c'),
    ));
    return (string) $resp['accessToken'];
}

function legion_moyklass_refresh_token($accessToken) {
    $resp = legion_moyklass_http(
        'POST',
        '/v1/company/auth/refreshToken',
        null,
        (string) $accessToken
    );
    if (empty($resp['accessToken'])) {
        throw new RuntimeException('МойКласс: refreshToken не вернул accessToken');
    }
    legion_moyklass_save_token_cache(array(
        'accessToken' => (string) $resp['accessToken'],
        'expiresAt' => isset($resp['expiresAt']) ? (string) $resp['expiresAt'] : '',
        'savedAt' => date('c'),
    ));
    return (string) $resp['accessToken'];
}

/**
 * @param array|null $body
 * @return array decoded JSON (object or list wrapped)
 */
/**
 * Query string для МойКласс: массивы как повторяющиеся ключи
 * (date=2026-11-18&classId=577345), не dateFrom/dateTo и не date[0]=.
 */
function legion_moyklass_build_query(array $query) {
    $parts = array();
    foreach ($query as $key => $val) {
        $key = (string) $key;
        if (is_array($val)) {
            foreach (array_values($val) as $item) {
                if (is_bool($item)) {
                    $item = $item ? 'true' : 'false';
                }
                if ($item === null || $item === '') {
                    continue;
                }
                $parts[] = rawurlencode($key) . '=' . rawurlencode((string) $item);
            }
            continue;
        }
        if ($val === null || $val === '') {
            continue;
        }
        if (is_bool($val)) {
            $val = $val ? 'true' : 'false';
        }
        $parts[] = rawurlencode($key) . '=' . rawurlencode((string) $val);
    }
    return implode('&', $parts);
}

function legion_moyklass_http($method, $path, $body = null, $token = null, $query = null) {
    $cfg = legion_moyklass_config();
    $url = $cfg['baseUrl'] . $path;
    if (is_array($query) && count($query)) {
        $qs = legion_moyklass_build_query($query);
        if ($qs !== '') {
            $url .= (strpos($url, '?') === false ? '?' : '&') . $qs;
        }
    }

    $payload = null;
    if ($body !== null) {
        if (is_string($body)) {
            $payload = $body;
        } else {
            $payload = json_encode($body, JSON_UNESCAPED_UNICODE);
            if ($payload === false) {
                throw new RuntimeException('МойКласс: не удалось собрать JSON');
            }
        }
    }

    $headers = array('Accept: application/json');
    if ($token) {
        $headers[] = 'x-access-token: ' . $token;
    }
    if ($payload !== null) {
        $headers[] = 'Content-Type: application/json; charset=utf-8';
        $headers[] = 'Content-Length: ' . strlen($payload);
    }

    // Лёгкий throttle: не чаще ~6 req/s
    static $lastAt = 0.0;
    $now = microtime(true);
    $wait = 0.17 - ($now - $lastAt);
    if ($wait > 0) {
        usleep((int) round($wait * 1e6));
    }
    $lastAt = microtime(true);

    $methodUp = strtoupper((string) $method);
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
    // PATCH/PUT с JSON-телом: иначе curl иногда шлёт пустой body → «Parse error»
    if ($payload !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        if ($methodUp === 'POST') {
            curl_setopt($ch, CURLOPT_POST, true);
        } else {
            curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $methodUp);
        }
    } else {
        curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $methodUp);
    }
    $raw = curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($errno) {
        throw new RuntimeException('МойКласс сеть: ' . $err);
    }
    $decoded = json_decode((string) $raw, true);
    if ($code === 401 && $token !== null) {
        throw new RuntimeException('МойКласс: 401 Unauthorized');
    }
    if ($code >= 400) {
        $msg = is_array($decoded) && isset($decoded['message'])
            ? (string) $decoded['message']
            : (is_array($decoded) && isset($decoded['error']) ? (string) $decoded['error'] : ('HTTP ' . $code));
        if (is_array($decoded) && !empty($decoded['errors'])) {
            $detail = is_string($decoded['errors'])
                ? $decoded['errors']
                : json_encode($decoded['errors'], JSON_UNESCAPED_UNICODE);
            if ($detail !== '' && $detail !== '[]' && $detail !== '{}') {
                $msg .= ' · ' . $detail;
            }
        }
        if ($msg === '' || $msg === 'API error' || $msg === 'МойКласс: API error') {
            $snippet = is_string($raw) ? substr(trim($raw), 0, 240) : '';
            if ($snippet !== '') {
                $msg = ($msg !== '' ? $msg : ('HTTP ' . $code)) . ' · ' . $snippet;
            }
        }
        throw new RuntimeException('МойКласс: ' . $msg);
    }
    if (!is_array($decoded)) {
        return array('_raw' => $raw, '_code' => $code);
    }
    return $decoded;
}

function legion_moyklass_request($method, $path, $body = null, $query = null) {
    try {
        $token = legion_moyklass_get_access_token(false);
        return legion_moyklass_http($method, $path, $body, $token, $query);
    } catch (RuntimeException $e) {
        if (strpos($e->getMessage(), '401') === false) {
            throw $e;
        }
        $token = legion_moyklass_get_access_token(true);
        return legion_moyklass_http($method, $path, $body, $token, $query);
    }
}

/**
 * Распаковать список из ответа API (голый массив или объект с ключом-списком).
 */
function legion_moyklass_extract_list(array $resp) {
    if (isset($resp[0]) || $resp === array()) {
        return $resp;
    }
    foreach ($resp as $key => $val) {
        if ($key === 'stats' || $key === 'meta') {
            continue;
        }
        if (is_array($val) && (isset($val[0]) || $val === array())) {
            return $val;
        }
    }
    return array();
}

function legion_moyklass_paginate($path, array $query = array(), $maxPages = 20, $limit = 100) {
    $all = array();
    $offset = 0;
    $limit = (int) $limit;
    if ($limit < 1) {
        $limit = 100;
    }
    if ($limit > 500) {
        $limit = 500;
    }
    for ($page = 0; $page < $maxPages; $page++) {
        $q = array_merge($query, array('limit' => $limit, 'offset' => $offset));
        $resp = legion_moyklass_request('GET', $path, null, $q);
        $chunk = legion_moyklass_extract_list($resp);
        foreach ($chunk as $row) {
            $all[] = $row;
        }
        if (count($chunk) < $limit) {
            break;
        }
        $offset += $limit;
    }
    return $all;
}

function legion_moyklass_list_classes() {
    return legion_moyklass_paginate('/v1/company/classes');
}

function legion_moyklass_list_managers() {
    return legion_moyklass_paginate('/v1/company/managers');
}

function legion_moyklass_list_lessons($dateFrom, $dateTo, $classId = null) {
    $dateFrom = preg_replace('/[^0-9\-]/', '', (string) $dateFrom);
    $dateTo = preg_replace('/[^0-9\-]/', '', (string) $dateTo);
    if ($dateFrom === '') {
        $dateFrom = date('Y-m-d');
    }
    if ($dateTo === '') {
        $dateTo = $dateFrom;
    }
    // API: date — массив из 1 (точный день) или 2 (диапазон) дат ISO
    $dates = ($dateFrom === $dateTo) ? array($dateFrom) : array($dateFrom, $dateTo);
    $query = array('date' => $dates);
    if ($classId) {
        $query['classId'] = array((int) $classId);
    }
    return legion_moyklass_paginate('/v1/company/lessons', $query);
}

function legion_moyklass_list_users(array $query = array()) {
    // Компании часто >2000 учеников — 50×100 = до 5000
    return legion_moyklass_paginate('/v1/company/users', $query, 50, 100);
}

/**
 * Имя клиента подходит под запрос: подстрока, перестановка ФИО, мягкий матч.
 */
function legion_moyklass_name_matches_query($name, $query) {
    $name = trim((string) $name);
    $query = trim((string) $query);
    if ($name === '' || $query === '') {
        return false;
    }
    $hay = legion_moyklass_norm_name($name);
    $q = legion_moyklass_norm_name($query);
    if ($hay === '' || $q === '') {
        return false;
    }
    if ($hay === $q || mb_strpos($hay, $q, 0, 'UTF-8') !== false) {
        return true;
    }
    foreach (legion_moyklass_name_keys($name) as $nk) {
        if ($nk === $q || mb_strpos($nk, $q, 0, 'UTF-8') !== false || mb_strpos($q, $nk, 0, 'UTF-8') !== false) {
            return true;
        }
    }
    $qToks = legion_moyklass_name_tokens($query);
    $nToks = legion_moyklass_name_tokens($name);
    if (!count($qToks) || !count($nToks)) {
        return false;
    }
    // Все слова запроса есть в имени (порядок не важен)
    $allIn = true;
    foreach ($qToks as $qt) {
        $hit = false;
        foreach ($nToks as $nt) {
            if ($qt === $nt || mb_strpos($nt, $qt, 0, 'UTF-8') === 0 || mb_strpos($qt, $nt, 0, 'UTF-8') === 0) {
                $hit = true;
                break;
            }
            if (function_exists('legion_moyklass_surnames_match') && legion_moyklass_surnames_match($qt, $nt)) {
                $hit = true;
                break;
            }
        }
        if (!$hit) {
            $allIn = false;
            break;
        }
    }
    if ($allIn) {
        return true;
    }
    return legion_moyklass_person_match_score($qToks, $nToks) >= 1;
}

/**
 * Поиск учеников по ФИО во всей базе компании (не только записанные в группу).
 * Сначала пробуем фильтр API, затем локальный скан списка.
 */
function legion_moyklass_search_users_by_name($query, $limit = 40) {
    $query = trim((string) $query);
    $limit = max(1, min(80, (int) $limit));
    if ($query === '') {
        return array();
    }
    $byId = array();

    // Чистый ID — сразу карточка ученика
    if (preg_match('/^\d{3,}$/', $query)) {
        try {
            $u = legion_moyklass_get_user((int) $query);
            if (!empty($u['id'])) {
                return array($u);
            }
        } catch (Exception $e) {
            // ниже обычный поиск
        }
    }

    $qToks = legion_moyklass_name_tokens($query);
    $parsedQ = legion_moyklass_parse_person_name($qToks);
    $surname = isset($parsedQ['surname']) ? (string) $parsedQ['surname'] : '';

    $tryFilters = array(
        array('search' => $query),
        array('name' => $query),
        array('query' => $query),
    );
    // API часто лучше ищет по одной фамилии, чем по полному ФИО
    if ($surname !== '' && $surname !== legion_moyklass_norm_name($query)) {
        $tryFilters[] = array('search' => $surname);
        $tryFilters[] = array('name' => $surname);
    }
    if (count($qToks) >= 2) {
        $tryFilters[] = array('search' => $qToks[0]);
    }

    foreach ($tryFilters as $filter) {
        try {
            $chunk = legion_moyklass_paginate('/v1/company/users', $filter, 5, 100);
        } catch (Exception $e) {
            continue;
        }
        if (!count($chunk)) {
            continue;
        }
        foreach ($chunk as $u) {
            if (!is_array($u)) {
                continue;
            }
            $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
            $name = isset($u['name']) ? trim((string) $u['name']) : '';
            if ($id <= 0 || $name === '') {
                continue;
            }
            if (!legion_moyklass_name_matches_query($name, $query)) {
                continue;
            }
            $byId[$id] = array(
                'id' => $id,
                'name' => $name,
                'fullName' => $name,
            );
        }
        if (count($byId) >= $limit) {
            break;
        }
    }

    // Добираем / fallback: кэш компании + токенный матч (перестановки ФИО)
    if (count($byId) < max(3, min(10, $limit))) {
        try {
            $all = legion_moyklass_list_company_users_cached(false);
        } catch (Exception $e) {
            $all = array();
        }
        foreach ($all as $u) {
            if (!is_array($u)) {
                continue;
            }
            $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
            $name = isset($u['name']) ? trim((string) $u['name']) : '';
            if ($id <= 0 || $name === '' || isset($byId[$id])) {
                continue;
            }
            if (!legion_moyklass_name_matches_query($name, $query)) {
                continue;
            }
            $byId[$id] = array(
                'id' => $id,
                'name' => $name,
                'fullName' => $name,
            );
            if (count($byId) >= $limit) {
                break;
            }
        }
    }

    $out = array_values($byId);
    usort($out, function ($a, $b) {
        return strcasecmp($a['name'], $b['name']);
    });
    if (count($out) > $limit) {
        $out = array_slice($out, 0, $limit);
    }
    return $out;
}

/** Записи учеников в группы (joins). */
function legion_moyklass_list_joins(array $query = array()) {
    // до ~2000 записей на группу
    return legion_moyklass_paginate('/v1/company/joins', $query, 40, 100);
}

/**
 * classId Касаткина: конфиг + группы по его managerId (без полного скана компании).
 */
function legion_moyklass_kasatkin_class_ids() {
    $ids = array();
    $primary = legion_moyklass_primary_class_id();
    if ($primary > 0) {
        $ids[$primary] = true;
    }
    $cfg = legion_moyklass_config();
    if (!empty($cfg['classIdsBySlot']) && is_array($cfg['classIdsBySlot'])) {
        foreach ($cfg['classIdsBySlot'] as $cid) {
            $cid = (int) $cid;
            if ($cid > 0) {
                $ids[$cid] = true;
            }
        }
    }
    $configOnly = $ids;
    // Добираем группы тренера точечно по managerId (1–2 запроса)
    if (!empty($cfg['managerIds']) && is_array($cfg['managerIds'])) {
        foreach ($cfg['managerIds'] as $mid) {
            $mid = (int) $mid;
            if ($mid <= 0) {
                continue;
            }
            try {
                $classes = legion_moyklass_paginate('/v1/company/classes', array(
                    'managerId' => $mid,
                ), 5, 100);
                foreach ($classes as $c) {
                    if (!is_array($c)) {
                        continue;
                    }
                    $cid = isset($c['id']) ? (int) $c['id'] : 0;
                    if ($cid > 0) {
                        // если в ответе явно другие менеджеры — пропускаем
                        $mids = array();
                        if (!empty($c['managerIds']) && is_array($c['managerIds'])) {
                            $mids = $c['managerIds'];
                        } elseif (!empty($c['managerId'])) {
                            $mids = array($c['managerId']);
                        }
                        $ok = !count($mids);
                        foreach ($mids as $m) {
                            if ((int) $m === $mid) {
                                $ok = true;
                                break;
                            }
                        }
                        if ($ok) {
                            $ids[$cid] = true;
                        }
                    }
                }
            } catch (Exception $e) {
                // оставим classId из конфига
            }
        }
    }
    // Если фильтр managerId проигнорирован и групп слишком много — только конфиг
    if (count($ids) > 25) {
        $ids = $configOnly;
    }
    return array_map('intval', array_keys($ids));
}

function legion_moyklass_enrolled_cache_path() {
    return __DIR__ . '/data/moyklass_enrolled_kasatkin.json';
}

function legion_moyklass_company_users_cache_path() {
    return __DIR__ . '/data/moyklass_company_users_cache.json';
}

/**
 * Все клиенты компании (id+name) с кэшем 12ч — для матчинга скана и поиска.
 */
function legion_moyklass_list_company_users_cached($forceRefresh = false) {
    if (function_exists('set_time_limit')) {
        @set_time_limit(120);
    }
    $cachePath = legion_moyklass_company_users_cache_path();
    if (!$forceRefresh && is_file($cachePath)) {
        $raw = @file_get_contents($cachePath);
        $cached = json_decode((string) $raw, true);
        if (is_array($cached) && !empty($cached['users']) && is_array($cached['users'])) {
            $age = isset($cached['savedAt']) ? (time() - strtotime((string) $cached['savedAt'])) : 999999;
            if ($age >= 0 && $age < 43200) {
                return $cached['users'];
            }
        }
    }

    $all = legion_moyklass_list_users();
    $users = array();
    foreach ($all as $u) {
        if (!is_array($u)) {
            continue;
        }
        $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
        $name = isset($u['name']) ? trim((string) $u['name']) : '';
        if ($id <= 0 || $name === '') {
            continue;
        }
        $users[] = array(
            'id' => $id,
            'name' => $name,
            'fullName' => $name,
        );
    }
    usort($users, function ($a, $b) {
        return strcasecmp($a['name'], $b['name']);
    });

    $dir = dirname($cachePath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents($cachePath, json_encode(array(
        'users' => $users,
        'count' => count($users),
        'savedAt' => date('c'),
    ), JSON_UNESCAPED_UNICODE));
    return $users;
}

/**
 * Ученики, записанные в группу(ы) Касаткина через joins.
 * Быстрый путь: joins по classId → один проход users → пересечение.
 */
function legion_moyklass_list_users_enrolled_kasatkin($forceRefresh = false) {
    if (function_exists('set_time_limit')) {
        @set_time_limit(120);
    }

    $cachePath = legion_moyklass_enrolled_cache_path();
    if (!$forceRefresh && is_file($cachePath)) {
        $raw = @file_get_contents($cachePath);
        $cached = json_decode((string) $raw, true);
        if (is_array($cached) && !empty($cached['users']) && is_array($cached['users'])) {
            $age = isset($cached['savedAt']) ? (time() - strtotime((string) $cached['savedAt'])) : 999999;
            // кэш на 12 часов для матчинга; кнопка «Клиенты и связки» шлёт force
            if ($age >= 0 && $age < 43200) {
                return array(
                    'users' => $cached['users'],
                    'classIds' => isset($cached['classIds']) ? $cached['classIds'] : array(),
                    'enrolledCount' => count($cached['users']),
                    'fromCache' => true,
                );
            }
        }
    }

    $classIds = legion_moyklass_kasatkin_class_ids();
    if (!count($classIds)) {
        throw new RuntimeException('Не привязана группа Касаткина — сначала «Привязать группу 19:00»');
    }

    $userIds = array();
    foreach ($classIds as $cid) {
        // classId скаляром; если пусто — пробуем массив (разные клиенты API)
        $joins = legion_moyklass_list_joins(array('classId' => (int) $cid));
        if (!count($joins)) {
            $joins = legion_moyklass_list_joins(array('classId' => array((int) $cid)));
        }
        foreach ($joins as $join) {
            if (!is_array($join)) {
                continue;
            }
            $uid = 0;
            if (isset($join['userId'])) {
                $uid = (int) $join['userId'];
            } elseif (isset($join['user_id'])) {
                $uid = (int) $join['user_id'];
            } elseif (isset($join['user']) && is_array($join['user']) && isset($join['user']['id'])) {
                $uid = (int) $join['user']['id'];
            }
            if ($uid > 0) {
                $userIds[$uid] = true;
            }
        }
    }
    $idList = array_map('intval', array_keys($userIds));
    if (!count($idList)) {
        return array(
            'users' => array(),
            'classIds' => $classIds,
            'enrolledCount' => 0,
            'fromCache' => false,
        );
    }

    $want = array_fill_keys($idList, true);
    // Один проход по users компании и пересечение с joins — без N пакетов userId
    // (пакетный userId у MK часто игнорируется и тянет всю базу по кругу → зависание)
    $all = legion_moyklass_list_company_users_cached(false);
    $byId = array();
    foreach ($all as $u) {
        if (!is_array($u)) {
            continue;
        }
        $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
        $name = isset($u['name']) ? trim((string) $u['name']) : '';
        if ($id <= 0 || $name === '' || empty($want[$id])) {
            continue;
        }
        $byId[$id] = array(
            'id' => $id,
            'name' => $name,
            'fullName' => $name,
        );
    }
    // Joins есть, а в пагинации users клиент пропал — добираем по ID
    foreach ($idList as $uid) {
        $uid = (int) $uid;
        if ($uid <= 0 || isset($byId[$uid])) {
            continue;
        }
        try {
            $u = legion_moyklass_get_user($uid);
            if (!empty($u['id']) && !empty($u['name'])) {
                $byId[(int) $u['id']] = array(
                    'id' => (int) $u['id'],
                    'name' => (string) $u['name'],
                    'fullName' => !empty($u['fullName']) ? (string) $u['fullName'] : (string) $u['name'],
                );
            }
        } catch (Exception $e) {
            // пропускаем недоступных
        }
    }

    $users = array_values($byId);
    usort($users, function ($a, $b) {
        return strcasecmp($a['name'], $b['name']);
    });

    $payload = array(
        'users' => $users,
        'classIds' => $classIds,
        'enrolledCount' => count($users),
        'savedAt' => date('c'),
        'fromCache' => false,
    );
    $dir = dirname($cachePath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents($cachePath, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));

    return $payload;
}

function legion_moyklass_list_lesson_records($lessonId) {
    // Журнал группы может быть >2000 — тянем щедро
    return legion_moyklass_paginate('/v1/company/lessonRecords', array(
        'lessonId' => (int) $lessonId,
    ), 40, 100);
}

/** Запись ученика на конкретное занятие (точечный запрос). */
function legion_moyklass_find_lesson_record($lessonId, $userId) {
    $lessonId = (int) $lessonId;
    $userId = (int) $userId;
    if ($lessonId <= 0 || $userId <= 0) {
        return null;
    }
    $tries = array(
        array('lessonId' => $lessonId, 'userId' => $userId),
        array('lessonId' => array($lessonId), 'userId' => $userId),
    );
    foreach ($tries as $q) {
        try {
            $list = legion_moyklass_paginate('/v1/company/lessonRecords', $q, 3, 50);
        } catch (Exception $e) {
            continue;
        }
        foreach ($list as $rec) {
            if (!is_array($rec)) {
                continue;
            }
            $uid = isset($rec['userId']) ? (int) $rec['userId'] : 0;
            $rid = isset($rec['id']) ? (int) $rec['id'] : (isset($rec['lessonRecordId']) ? (int) $rec['lessonRecordId'] : 0);
            if ($uid === $userId && $rid > 0) {
                return array(
                    'id' => $rid,
                    'visit' => legion_moyklass_record_is_visited($rec),
                    'raw' => $rec,
                );
            }
        }
    }
    return null;
}

/**
 * Создать запись ученика на занятие.
 * POST /v1/company/lessonRecords
 */
function legion_moyklass_create_lesson_record($lessonId, $userId) {
    $lessonId = (int) $lessonId;
    $userId = (int) $userId;
    if ($lessonId <= 0 || $userId <= 0) {
        throw new InvalidArgumentException('Нужны lessonId и userId');
    }
    $resp = legion_moyklass_request('POST', '/v1/company/lessonRecords', array(
        'lessonId' => $lessonId,
        'userId' => $userId,
    ));
    $rid = 0;
    if (is_array($resp)) {
        if (!empty($resp['id'])) {
            $rid = (int) $resp['id'];
        } elseif (!empty($resp['lessonRecordId'])) {
            $rid = (int) $resp['lessonRecordId'];
        } elseif (!empty($resp['lessonRecord']['id'])) {
            $rid = (int) $resp['lessonRecord']['id'];
        }
    }
    if ($rid <= 0) {
        // иногда API отвечает 200 без тела — перечитаем
        $found = legion_moyklass_find_lesson_record($lessonId, $userId);
        if ($found) {
            return $found;
        }
        throw new RuntimeException('МойКласс не вернул id записи на занятие');
    }
    return array(
        'id' => $rid,
        'visit' => false,
        'raw' => is_array($resp) ? $resp : array(),
    );
}

/** Найти или создать запись на занятие. */
function legion_moyklass_ensure_lesson_record($lessonId, $userId) {
    $existing = legion_moyklass_find_lesson_record($lessonId, $userId);
    if ($existing) {
        return $existing;
    }
    return legion_moyklass_create_lesson_record($lessonId, $userId);
}

/**
 * Сопоставить ФИО с уже стоящими в журнале занятия (Миша на уроке ↔ Михаил в таблице).
 * Возвращает тот же формат, что resolve_user_id.
 */
function legion_moyklass_resolve_against_roster($name, array $recordByUser, array $index) {
    $boardToks = legion_moyklass_name_tokens($name);
    if (!count($boardToks) || !count($recordByUser)) {
        return array('userId' => 0, 'status' => 'not_found', 'candidates' => array());
    }
    $byId = isset($index['byId']) && is_array($index['byId']) ? $index['byId'] : array();
    $bestUid = 0;
    $bestScore = 0;
    $hits = array();
    foreach ($recordByUser as $uid => $_meta) {
        $uid = (int) $uid;
        if ($uid <= 0) {
            continue;
        }
        $mkName = isset($byId[$uid]) ? (string) $byId[$uid] : '';
        if ($mkName === '') {
            try {
                $u = legion_moyklass_get_user($uid);
                $mkName = isset($u['name']) ? (string) $u['name'] : '';
                if ($mkName !== '' && !isset($byId[$uid])) {
                    $byId[$uid] = $mkName;
                    $index['byId'][$uid] = $mkName;
                }
            } catch (Exception $e) {
                continue;
            }
        }
        if ($mkName === '') {
            continue;
        }
        $score = legion_moyklass_person_match_score($boardToks, legion_moyklass_name_tokens($mkName));
        if ($score < 1) {
            continue;
        }
        // Полный матч имени+фамилии (Михаил↔Миша = 2) — сильный сигнал
        if ($score > $bestScore) {
            $bestScore = $score;
            $bestUid = $uid;
            $hits = array($uid);
        } elseif ($score === $bestScore) {
            $hits[] = $uid;
        }
    }
    if ($bestUid <= 0) {
        return array('userId' => 0, 'status' => 'not_found', 'candidates' => array());
    }
    $hits = array_values(array_unique(array_map('intval', $hits)));
    if (count($hits) === 1 && $bestScore >= 2) {
        return array(
            'userId' => $bestUid,
            'status' => 'matched',
            'candidates' => array(),
        );
    }
    if (count($hits) === 1 && $bestScore >= 1) {
        return array(
            'userId' => 0,
            'status' => 'needs_confirm',
            'candidates' => legion_moyklass_candidate_rows($hits, array('byId' => $byId)),
        );
    }
    return array(
        'userId' => 0,
        'status' => 'ambiguous',
        'candidates' => legion_moyklass_candidate_rows(array_slice($hits, 0, 8), array('byId' => $byId)),
    );
}

function legion_moyklass_list_subscriptions($userId = null, array $extraQuery = array()) {
    $q = array();
    if ($userId) {
        $q['userId'] = (int) $userId;
    }
    foreach ($extraQuery as $k => $v) {
        if ($v === null || $v === '') {
            continue;
        }
        $q[$k] = $v;
    }
    return legion_moyklass_paginate('/v1/company/userSubscriptions', $q);
}

/**
 * Почему нельзя списывать (пустая строка = можно).
 * Действующий АБ в MK: statusId=2 (Активный), оплачен, есть остаток,
 * срок не истёк, группа подходит (если classIds заданы).
 * Раньше игнорировали statusId/endDate → «Спишется 7/8» на мёртвом АБ (как у Величко).
 */
function legion_moyklass_subscription_skip_reason(array $sub, $today = null, $classId = 0) {
    if ($today === null || $today === '') {
        $today = date('Y-m-d');
    }
    $classId = (int) $classId;
    $visitCount = isset($sub['visitCount']) ? (int) $sub['visitCount'] : 0;
    $visited = legion_moyklass_subscription_visited_count($sub);
    $left = $visitCount > 0 ? max(0, $visitCount - $visited) : 0;
    if ($visitCount <= 0) {
        return 'безлимит/нет занятий в аб';
    }
    if ($left <= 0) {
        return 'остаток 0 (' . $visited . '/' . $visitCount . ')';
    }
    // payed в API — сумма (number); 0 / пусто = не оплачен
    if (array_key_exists('payed', $sub) && (float) $sub['payed'] <= 0) {
        return 'не оплачен (' . $visited . '/' . $visitCount . ')';
    }
    // OpenAPI: 1 неактивный, 2 активный, 3 заморожен, 4 окончен
    $statusId = isset($sub['statusId']) ? (int) $sub['statusId'] : 0;
    if ($statusId > 0 && $statusId !== 2) {
        $statusMap = array(
            1 => 'не активный',
            3 => 'заморожен',
            4 => 'окончен',
        );
        $label = isset($statusMap[$statusId]) ? $statusMap[$statusId] : ('#' . $statusId);
        return 'статус «' . $label . '» (' . $visited . '/' . $visitCount . ')';
    }
    $statusName = '';
    if (isset($sub['status']['name'])) {
        $statusName = mb_strtolower(trim((string) $sub['status']['name']), 'UTF-8');
    } elseif (isset($sub['statusName'])) {
        $statusName = mb_strtolower(trim((string) $sub['statusName']), 'UTF-8');
    }
    if ($statusName !== '') {
        $bad = array('завершен', 'завершён', 'окончен', 'закрыт', 'удален', 'удалён', 'отменен', 'отменён', 'не актив');
        foreach ($bad as $w) {
            if (mb_strpos($statusName, $w, 0, 'UTF-8') !== false) {
                return 'статус «' . $statusName . '»';
            }
        }
        if (mb_strpos($statusName, 'заморож', 0, 'UTF-8') !== false) {
            return 'заморожен';
        }
    }
    $end = isset($sub['endDate']) ? (string) $sub['endDate'] : '';
    $endDay = $end !== '' ? substr($end, 0, 10) : '';
    if ($endDay !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $endDay) && $endDay < $today) {
        return 'срок до ' . $endDay . ' (' . $visited . '/' . $visitCount . ')';
    }
    if ($classId > 0 && !empty($sub['classIds']) && is_array($sub['classIds'])) {
        $ids = array();
        foreach ($sub['classIds'] as $cid) {
            $cid = (int) $cid;
            if ($cid > 0) {
                $ids[$cid] = true;
            }
        }
        if (count($ids) && empty($ids[$classId])) {
            return 'другая группа';
        }
    }
    return '';
}

function legion_moyklass_subscription_is_coverable(array $sub, $today = null, $classId = 0) {
    return legion_moyklass_subscription_skip_reason($sub, $today, $classId) === '';
}

function legion_moyklass_subscription_visited_count(array $sub) {
    // OpenAPI рекомендует stats.totalVisited вместо visitedCount
    if (isset($sub['stats']['totalVisited'])) {
        return (int) $sub['stats']['totalVisited'];
    }
    if (isset($sub['stats_total_visited'])) {
        return (int) $sub['stats_total_visited'];
    }
    if (isset($sub['totalVisited'])) {
        return (int) $sub['totalVisited'];
    }
    if (isset($sub['visitedCount'])) {
        return (int) $sub['visitedCount'];
    }
    return 0;
}

/** Справочник видов абонементов (каталог), не абонементы учеников. */
function legion_moyklass_list_subscription_types() {
    return legion_moyklass_paginate('/v1/company/subscriptions');
}

function legion_moyklass_subscription_types_path() {
    return __DIR__ . '/data/moyklass_subscription_types.json';
}

/**
 * Ожидаемые виды из CRM Касаткина (Самара / Юных Пионеров) — для подписи,
 * пока нет id с API, и для сопоставления после синка.
 */
function legion_moyklass_subscription_types_seed() {
    return array(
        array('name' => 'Первое занятие', 'visitCount' => 1, 'price' => 490, 'periodLabel' => 'бессрочный'),
        array('name' => 'Разовое (650 рублей)', 'visitCount' => 1, 'price' => 650, 'periodLabel' => 'бессрочный'),
        array('name' => '8 занятий - абонемент', 'visitCount' => 8, 'price' => 4600, 'periodLabel' => '31 день'),
        array('name' => '10 занятий - абонемент', 'visitCount' => 10, 'price' => 5750, 'periodLabel' => '45 дней'),
        array('name' => '12 занятий - абонемент', 'visitCount' => 12, 'price' => 6900, 'periodLabel' => '45 дней'),
        array('name' => '30 занятий - абонемент', 'visitCount' => 30, 'price' => 14850, 'periodLabel' => '4 месяца'),
        array('name' => '50 занятий - абонемент', 'visitCount' => 50, 'price' => 24750, 'periodLabel' => '6 месяцев'),
        array('name' => '100 занятий - абонемент', 'visitCount' => 100, 'price' => 49500, 'periodLabel' => '1 год'),
    );
}

function legion_moyklass_normalize_subscription_type_row(array $row) {
    $id = isset($row['id']) ? (int) $row['id'] : (isset($row['subscriptionId']) ? (int) $row['subscriptionId'] : 0);
    $name = isset($row['name']) ? trim((string) $row['name']) : '';
    $visits = isset($row['visitCount']) ? (int) $row['visitCount'] : (isset($row['visit_count']) ? (int) $row['visit_count'] : 0);
    $price = isset($row['price']) ? (int) $row['price'] : 0;
    $period = isset($row['period']) ? (int) $row['period'] : 0;
    $periodLabel = isset($row['periodLabel']) ? (string) $row['periodLabel'] : '';
    if ($periodLabel === '' && $period > 0) {
        $periodLabel = $period . ' дн.';
    }
    $key = $price > 0 ? ('p' . $price) : ('v' . $visits . '_' . preg_replace('/\s+/u', '_', $name));
    return array(
        'id' => $id,
        'name' => $name,
        'visitCount' => $visits,
        'price' => $price,
        'period' => $period,
        'periodLabel' => $periodLabel,
        'key' => $key,
        'label' => $name !== ''
            ? ($name . ' · ' . $price . '₽ · ' . ($visits > 0 ? ($visits . ' зан.') : ''))
            : ($price . '₽ / ' . $visits),
    );
}

function legion_moyklass_subscription_types_load() {
    $path = legion_moyklass_subscription_types_path();
    if (is_file($path)) {
        $raw = @file_get_contents($path);
        $data = json_decode((string) $raw, true);
        if (is_array($data) && !empty($data['types']) && is_array($data['types'])) {
            $out = array();
            foreach ($data['types'] as $row) {
                if (!is_array($row)) {
                    continue;
                }
                $norm = legion_moyklass_normalize_subscription_type_row($row);
                if ($norm['name'] !== '' || $norm['price'] > 0) {
                    $out[] = $norm;
                }
            }
            if (count($out)) {
                return array(
                    'types' => $out,
                    'savedAt' => isset($data['savedAt']) ? (string) $data['savedAt'] : '',
                    'source' => isset($data['source']) ? (string) $data['source'] : 'cache',
                );
            }
        }
    }
    $seed = array();
    foreach (legion_moyklass_subscription_types_seed() as $row) {
        $seed[] = legion_moyklass_normalize_subscription_type_row($row);
    }
    return array('types' => $seed, 'savedAt' => '', 'source' => 'seed');
}

function legion_moyklass_subscription_types_save(array $types) {
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $path = legion_moyklass_subscription_types_path();
    $payload = array(
        'types' => array_values($types),
        'savedAt' => date('c'),
        'source' => 'api',
    );
    @file_put_contents($path, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    return $payload;
}

/** Стянуть виды абонементов из МойКласс и сохранить. */
function legion_moyklass_sync_subscription_types() {
    if (!legion_moyklass_configured()) {
        throw new RuntimeException('МойКласс не настроен');
    }
    $raw = legion_moyklass_list_subscription_types();
    $seedPrices = array();
    foreach (legion_moyklass_subscription_types_seed() as $s) {
        $seedPrices[(int) $s['price']] = true;
    }
    $matched = array();
    $other = array();
    foreach ($raw as $row) {
        if (!is_array($row)) {
            continue;
        }
        $norm = legion_moyklass_normalize_subscription_type_row($row);
        if ($norm['id'] <= 0) {
            continue;
        }
        if (!empty($seedPrices[(int) $norm['price']])) {
            $matched[] = $norm;
        } else {
            $other[] = $norm;
        }
    }
    // Берём наш прайс ЮП; если API не отдал совпадений — весь каталог компании
    $types = count($matched) ? $matched : $other;
    if (!count($types)) {
        throw new RuntimeException('МойКласс не вернул виды абонементов');
    }
    usort($types, function ($a, $b) {
        return (int) $a['price'] - (int) $b['price'];
    });
    return legion_moyklass_subscription_types_save($types);
}

/**
 * Индекс лучших абонементов, с которых можно списывать: userId => info.
 * Неоплаченные/просроченные/оконченные не попадают (→ в превью «нужна оплата»).
 * $opts: classId (фильтр группы), date (YYYY-MM-DD день занятия).
 */
function legion_moyklass_subscriptions_best_by_user(array $onlyUserIds = array(), array $opts = array()) {
    $want = array();
    foreach ($onlyUserIds as $uid) {
        $uid = (int) $uid;
        if ($uid > 0) {
            $want[$uid] = true;
        }
    }
    $filter = count($want) > 0;
    $classId = isset($opts['classId']) ? (int) $opts['classId'] : 0;
    $today = isset($opts['date']) ? preg_replace('/[^0-9\-]/', '', (string) $opts['date']) : '';
    if ($today === '') {
        $today = date('Y-m-d');
    }
    $subs = array();
    if ($filter) {
        // Всегда точечно по userId: общий список компании часто неполный
        // (на дне 30+ человек аб «терялись» → ложное «нужна оплата»).
        foreach (array_keys($want) as $uid) {
            try {
                foreach (legion_moyklass_list_subscriptions($uid) as $sub) {
                    if (is_array($sub)) {
                        $subs[] = $sub;
                    }
                }
            } catch (Exception $e) {
                // пропускаем одного ученика, остальных тянем
            }
        }
    } else {
        $subs = legion_moyklass_list_subscriptions();
    }

    $bestByUser = array();
    $unpaidHint = array();
    $skipHint = array();
    foreach ($subs as $sub) {
        if (!is_array($sub)) {
            continue;
        }
        $uid = isset($sub['userId']) ? (int) $sub['userId'] : 0;
        if ($uid <= 0) {
            continue;
        }
        if ($filter && empty($want[$uid])) {
            continue;
        }
        $visitCount = isset($sub['visitCount']) ? (int) $sub['visitCount'] : 0;
        $visited = legion_moyklass_subscription_visited_count($sub);
        $left = $visitCount > 0 ? max(0, $visitCount - $visited) : 0;
        $end = isset($sub['endDate']) ? (string) $sub['endDate'] : '';
        $begin = isset($sub['beginDate']) ? (string) $sub['beginDate'] : '';
        $endDay = $end !== '' ? substr($end, 0, 10) : '';
        $payedAmount = array_key_exists('payed', $sub) ? (float) $sub['payed'] : -1;
        $payed = $payedAmount < 0 ? true : ($payedAmount > 0);
        $statusId = isset($sub['statusId']) ? (int) $sub['statusId'] : 0;
        $name = '';
        if (isset($sub['subscription']['name'])) {
            $name = (string) $sub['subscription']['name'];
        } elseif (isset($sub['name'])) {
            $name = (string) $sub['name'];
        }
        $sid = isset($sub['id']) ? (int) $sub['id'] : (isset($sub['userSubscriptionId']) ? (int) $sub['userSubscriptionId'] : 0);
        $typeId = isset($sub['subscriptionId']) ? (int) $sub['subscriptionId'] : 0;

        $skipReason = legion_moyklass_subscription_skip_reason($sub, $today, $classId);
        if ($skipReason !== '') {
            $hintScore = $left * 1000 + ($visitCount > 0 ? $visitCount : 0);
            if (!isset($skipHint[$uid]) || $hintScore > $skipHint[$uid]['_score']) {
                $skipHint[$uid] = array(
                    '_score' => $hintScore,
                    'used' => $visited,
                    'total' => $visitCount,
                    'left' => $left,
                    'name' => $name,
                    'payed' => $payed,
                    'reason' => $skipReason,
                    'label' => $visitCount > 0 ? ($visited . '/' . $visitCount) : $skipReason,
                );
            }
            if (!$payed && $left > 0) {
                if (!isset($unpaidHint[$uid]) || $hintScore > $unpaidHint[$uid]['_score']) {
                    $unpaidHint[$uid] = array(
                        '_score' => $hintScore,
                        'used' => $visited,
                        'total' => $visitCount,
                        'left' => $left,
                        'name' => $name,
                        'payed' => false,
                        'label' => $visited . '/' . $visitCount,
                    );
                }
            }
            continue;
        }

        $score = ($left * 1000000) + ($payed ? 100000 : 0) + ($endDay ? (int) strtotime($endDay) : 0);
        if (!isset($bestByUser[$uid]) || $score > $bestByUser[$uid]['_score']) {
            $nextUsed = $visited + 1;
            $bestByUser[$uid] = array(
                '_score' => $score,
                'userSubscriptionId' => $sid,
                'subscriptionTypeId' => $typeId,
                'name' => $name,
                'used' => $visited,
                'total' => $visitCount,
                'left' => $left,
                'endDate' => $endDay,
                'beginDate' => $begin !== '' ? substr($begin, 0, 10) : '',
                'payed' => $payed,
                'statusId' => $statusId,
                'label' => $visitCount > 0
                    ? ($name !== ''
                        ? ($name . ' · ' . $visited . '/' . $visitCount . ' (ост. ' . $left . ')')
                        : ($visited . '/' . $visitCount . ', ост. ' . $left))
                    : ($name !== '' ? $name : 'абонемент'),
                'deductLabel' => ($left > 0 && $visitCount > 0)
                    ? ('Спишется занятие ' . $nextUsed . '/' . $visitCount . ', останется ' . max(0, $left - 1))
                    : '',
            );
        }
    }
    // Приклеиваем unpaid-подсказки к результату без покрытия
    foreach ($unpaidHint as $uid => $hint) {
        if (isset($bestByUser[$uid])) {
            continue;
        }
        unset($hint['_score']);
        $bestByUser[$uid] = array(
            'userSubscriptionId' => 0,
            'subscriptionTypeId' => 0,
            'name' => isset($hint['name']) ? $hint['name'] : '',
            'used' => (int) $hint['used'],
            'total' => (int) $hint['total'],
            'left' => 0,
            'endDate' => '',
            'beginDate' => '',
            'payed' => false,
            'statusId' => 0,
            'unpaid' => true,
            'unpaidLabel' => isset($hint['label']) ? $hint['label'] : '',
            'label' => 'Неоплаченный абонемент · ' . (isset($hint['label']) ? $hint['label'] : ''),
            'deductLabel' => '',
            'skipReason' => 'не оплачен',
        );
    }
    // Другие причины отказа (закончен / заморожен) — чтобы в UI не писать голое «нет аб»
    foreach ($skipHint as $uid => $hint) {
        if (isset($bestByUser[$uid])) {
            continue;
        }
        unset($hint['_score']);
        $bestByUser[$uid] = array(
            'userSubscriptionId' => 0,
            'subscriptionTypeId' => 0,
            'name' => isset($hint['name']) ? $hint['name'] : '',
            'used' => (int) $hint['used'],
            'total' => (int) $hint['total'],
            'left' => 0,
            'endDate' => '',
            'beginDate' => '',
            'payed' => !empty($hint['payed']),
            'statusId' => 0,
            'unpaid' => false,
            'skipReason' => isset($hint['reason']) ? $hint['reason'] : '',
            'unpaidLabel' => isset($hint['label']) ? $hint['label'] : '',
            'label' => (isset($hint['name']) && $hint['name'] !== '' ? $hint['name'] . ' · ' : '')
                . (isset($hint['label']) ? $hint['label'] : '')
                . (isset($hint['reason']) && $hint['reason'] !== '' ? (' · ' . $hint['reason']) : ''),
            'deductLabel' => '',
        );
    }
    return $bestByUser;
}

/** GET /v1/company/paymentTypes — виды оплаты (Наличные, Карта…). */
function legion_moyklass_list_payment_types() {
    return legion_moyklass_paginate('/v1/company/paymentTypes');
}

/**
 * paymentTypeId для прихода: opts → moyklass.php → кэш → API (предпочитаем «Наличн»).
 */
function legion_moyklass_default_payment_type_id(array $opts = array()) {
    if (!empty($opts['paymentTypeId'])) {
        $id = (int) $opts['paymentTypeId'];
        if ($id > 0) {
            return $id;
        }
    }
    $cfg = legion_moyklass_config();
    if (!empty($cfg['paymentTypeId'])) {
        $id = (int) $cfg['paymentTypeId'];
        if ($id > 0) {
            return $id;
        }
    }
    $cachePath = __DIR__ . '/data/moyklass_payment_type.json';
    if (is_file($cachePath)) {
        $raw = @file_get_contents($cachePath);
        $data = json_decode((string) $raw, true);
        if (is_array($data) && !empty($data['id'])) {
            return (int) $data['id'];
        }
    }
    $types = array();
    try {
        $types = legion_moyklass_list_payment_types();
    } catch (Exception $e) {
        $types = array();
    }
    if (!count($types)) {
        throw new RuntimeException('МойКласс не вернул типы оплаты (paymentTypes)');
    }
    $prefer = array('налич', 'cash', 'касса', 'картой', 'карт', 'терминал', 'перевод');
    $best = null;
    $bestScore = -1;
    foreach ($types as $t) {
        if (!is_array($t) || empty($t['id'])) {
            continue;
        }
        $name = mb_strtolower(trim((string) (isset($t['name']) ? $t['name'] : '')), 'UTF-8');
        $score = 0;
        foreach ($prefer as $i => $needle) {
            if ($name !== '' && mb_strpos($name, $needle, 0, 'UTF-8') !== false) {
                $score = 100 - $i;
                break;
            }
        }
        if ($best === null || $score > $bestScore) {
            $best = $t;
            $bestScore = $score;
        }
    }
    if ($best === null) {
        throw new RuntimeException('Нет подходящего paymentTypeId');
    }
    $dir = __DIR__ . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents($cachePath, json_encode(array(
        'id' => (int) $best['id'],
        'name' => isset($best['name']) ? (string) $best['name'] : '',
        'savedAt' => date('c'),
    ), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    return (int) $best['id'];
}

/**
 * Внести платёж (приход) — как кнопка «Внести платеж» в UI МойКласс.
 * POST /v1/company/payments
 * На практике обязателен paymentTypeId (даже если в части схем OpenAPI его нет в required).
 */
function legion_moyklass_create_payment($userId, $summa, array $opts = array()) {
    $userId = (int) $userId;
    $summa = (float) $summa;
    if ($userId <= 0 || $summa <= 0) {
        throw new InvalidArgumentException('Нужны userId и сумма платежа');
    }
    $today = isset($opts['date']) ? preg_replace('/[^0-9\-]/', '', (string) $opts['date']) : date('Y-m-d');
    if ($today === '') {
        $today = date('Y-m-d');
    }
    $paymentTypeId = legion_moyklass_default_payment_type_id($opts);
    $body = array(
        'userId' => $userId,
        'date' => $today,
        'summa' => $summa,
        'optype' => 'income',
        'paymentTypeId' => $paymentTypeId,
    );
    if (!empty($opts['userSubscriptionId'])) {
        $body['userSubscriptionId'] = (int) $opts['userSubscriptionId'];
    }
    if (!empty($opts['filialId'])) {
        $body['filialId'] = (int) $opts['filialId'];
    }
    if (!empty($opts['comment'])) {
        $body['comment'] = (string) $opts['comment'];
    }
    return legion_moyklass_request('POST', '/v1/company/payments', $body);
}

/**
 * Найти неоплаченный АБ ученика того же вида (после прошлых сбоев платежа).
 */
function legion_moyklass_find_unpaid_user_subscription($userId, $subscriptionTypeId) {
    $userId = (int) $userId;
    $subscriptionTypeId = (int) $subscriptionTypeId;
    if ($userId <= 0 || $subscriptionTypeId <= 0) {
        return null;
    }
    $best = null;
    $bestId = 0;
    try {
        $subs = legion_moyklass_list_subscriptions($userId);
    } catch (Exception $e) {
        return null;
    }
    foreach ($subs as $sub) {
        if (!is_array($sub)) {
            continue;
        }
        $typeId = isset($sub['subscriptionId']) ? (int) $sub['subscriptionId'] : 0;
        if ($typeId !== $subscriptionTypeId) {
            continue;
        }
        $payed = array_key_exists('payed', $sub) ? (float) $sub['payed'] : 0;
        if ($payed > 0) {
            continue;
        }
        $statusId = isset($sub['statusId']) ? (int) $sub['statusId'] : 0;
        // 4 = окончен — не трогаем; 1/2 ок для доплаты
        if ($statusId === 4 || $statusId === 3) {
            continue;
        }
        $sid = isset($sub['id']) ? (int) $sub['id'] : 0;
        if ($sid > $bestId) {
            $bestId = $sid;
            $best = $sub;
        }
    }
    return $best;
}

/** Вытащить id из ответа создания абонемента/платежа. */
function legion_moyklass_extract_created_id($resp, array $keys = array('id')) {
    if (!is_array($resp)) {
        return 0;
    }
    foreach ($keys as $key) {
        if (!empty($resp[$key])) {
            return (int) $resp[$key];
        }
    }
    return 0;
}

/**
 * Продать вид абонемента + внести оплату (как админ: платёж → АБ → «Внести платеж»).
 * 1) POST /v1/company/userSubscriptions (без readOnly price/payed)
 * 2) POST /v1/company/payments с paymentTypeId
 * Если уже есть неоплаченный АБ того же вида (после сбоя) — только доплачиваем его.
 */
function legion_moyklass_sell_subscription($userId, $subscriptionTypeId, array $opts = array()) {
    $userId = (int) $userId;
    $subscriptionTypeId = (int) $subscriptionTypeId;
    if ($userId <= 0 || $subscriptionTypeId <= 0) {
        throw new InvalidArgumentException('Нужны userId и subscriptionId');
    }
    $today = isset($opts['date']) ? preg_replace('/[^0-9\-]/', '', (string) $opts['date']) : date('Y-m-d');
    if ($today === '') {
        $today = date('Y-m-d');
    }
    $classId = isset($opts['classId']) ? (int) $opts['classId'] : legion_moyklass_primary_class_id();
    if ($classId <= 0) {
        throw new InvalidArgumentException('Нужен classId (mainClassId) для продажи абонемента');
    }
    $managerId = legion_moyklass_sale_manager_id($opts);
    $price = isset($opts['price']) ? (float) $opts['price'] : 0;

    $created = null;
    $usId = 0;
    $reused = legion_moyklass_find_unpaid_user_subscription($userId, $subscriptionTypeId);
    if (is_array($reused) && !empty($reused['id'])) {
        $created = $reused;
        $usId = (int) $reused['id'];
        if ($price <= 0 && isset($reused['price'])) {
            $price = (float) $reused['price'];
        }
    } else {
        // OpenAPI: price и payed — readOnly при создании АБ.
        $body = array(
            'userId' => $userId,
            'subscriptionId' => $subscriptionTypeId,
            'sellDate' => $today,
            'beginDate' => $today,
            'mainClassId' => $classId,
            'classIds' => array($classId),
            'managerId' => $managerId,
        );
        if (!empty($opts['comment'])) {
            $body['comment'] = (string) $opts['comment'];
        }

        $created = legion_moyklass_request('POST', '/v1/company/userSubscriptions', $body);
        $usId = legion_moyklass_extract_created_id($created, array('id', 'userSubscriptionId'));
        if ($usId <= 0 && is_array($created) && !empty($created['userSubscription']['id'])) {
            $usId = (int) $created['userSubscription']['id'];
        }
    }
    if ($usId <= 0) {
        throw new RuntimeException('МойКласс не вернул id созданного абонемента');
    }
    if (!is_array($created)) {
        $created = array('id' => $usId);
    }
    $created['_userSubscriptionId'] = $usId;
    $created['_reusedUnpaid'] = is_array($reused);

    if ($price <= 0 && isset($created['price'])) {
        $price = (float) $created['price'];
    }
    if ($price <= 0) {
        throw new RuntimeException('Неизвестна сумма для платежа по абонементу #' . $usId);
    }

    try {
        $payment = legion_moyklass_create_payment($userId, $price, array(
            'date' => $today,
            'userSubscriptionId' => $usId,
            'comment' => !empty($opts['comment']) ? (string) $opts['comment'] : 'Админ Легион',
        ));
        $created['_payment'] = $payment;
    } catch (Exception $e) {
        throw new RuntimeException(
            'Абонемент ' . (is_array($reused) ? 'уже был' : 'создан')
            . ' (#' . $usId . '), но платёж не прошёл: ' . $e->getMessage()
        );
    }

    return $created;
}

function legion_moyklass_patch_lesson_record($recordId, array $fields) {
    $path = '/v1/company/lessonRecords/' . (int) $recordId;
    // visit лучше слать как boolean; при Parse error пробуем 1
    try {
        return legion_moyklass_request('PATCH', $path, $fields);
    } catch (RuntimeException $e) {
        if (stripos($e->getMessage(), 'Parse error') === false) {
            throw $e;
        }
        $alt = $fields;
        if (array_key_exists('visit', $alt)) {
            $alt['visit'] = !empty($alt['visit']) ? 1 : 0;
        }
        try {
            return legion_moyklass_request('PATCH', $path, $alt);
        } catch (RuntimeException $e2) {
            // Некоторые клиенты МойКласс шлют POST на тот же URL
            return legion_moyklass_request('POST', $path, $fields);
        }
    }
}

/** Дата занятия YYYY-MM-DD из полей МойКласс. */
function legion_moyklass_lesson_date($lesson) {
    if (!is_array($lesson)) {
        return '';
    }
    foreach (array('date', 'beginTime', 'begin_time', 'startDate') as $key) {
        if (empty($lesson[$key])) {
            continue;
        }
        $t = (string) $lesson[$key];
        if (preg_match('/(\d{4}-\d{2}-\d{2})/', $t, $m)) {
            return $m[1];
        }
    }
    return '';
}

function legion_moyklass_lesson_hour($lesson) {
    $t = '';
    if (!empty($lesson['beginTime'])) {
        $t = (string) $lesson['beginTime'];
    } elseif (!empty($lesson['date'])) {
        $t = (string) $lesson['date'];
    }
    if (preg_match('/(\d{1,2}):(\d{2})/', $t, $m)) {
        return (int) $m[1];
    }
    if (preg_match('/T(\d{2})/', $t, $m)) {
        return (int) $m[1];
    }
    return null;
}

/**
 * Probe: только группы тренера (managerIds) + занятия; подсказка — группа 19:00.
 */
function legion_moyklass_probe($daysAhead = 3) {
    $cfg = legion_moyklass_config();
    if (!legion_moyklass_configured()) {
        return array(
            'configured' => false,
            'message' => 'Скопируйте api/moyklass.example.php → api/moyklass.php и вставьте apiKey',
            'classes' => array(),
            'lessons' => array(),
            'managers' => array(),
            'suggestedManagerId' => 0,
            'suggestedClassId' => 0,
            'suggestedSlots' => array(17 => 0, 18 => 0, 19 => 0),
            'configClassId' => 0,
            'configSlots' => $cfg['classIdsBySlot'],
            'coachSlug' => $cfg['coachSlug'],
            'managerIds' => $cfg['managerIds'],
        );
    }

    $today = date('Y-m-d');
    $until = date('Y-m-d', strtotime('+' . max(0, (int) $daysAhead) . ' days'));
    $managerIds = $cfg['managerIds'];

    $classesAll = legion_moyklass_list_classes();
    $allowedClassIds = array();
    $classesOut = array();
    foreach ($classesAll as $c) {
        if (!is_array($c) || empty($c['id'])) {
            continue;
        }
        if (!legion_moyklass_class_belongs_to_coach($c, $managerIds)) {
            continue;
        }
        $cid = (int) $c['id'];
        $allowedClassIds[$cid] = true;
        $mids = array();
        if (isset($c['managerIds']) && is_array($c['managerIds'])) {
            foreach ($c['managerIds'] as $mid) {
                $mids[] = (int) $mid;
            }
        }
        $classesOut[] = array(
            'id' => $cid,
            'name' => isset($c['name']) ? (string) $c['name'] : '',
            'beginTime' => isset($c['beginTime']) ? (string) $c['beginTime'] : '',
            'status' => isset($c['status']) ? $c['status'] : null,
            'filialId' => isset($c['filialId']) ? (int) $c['filialId'] : null,
            'managerIds' => $mids,
        );
    }

    $classById = array();
    foreach ($classesOut as $c) {
        $classById[(int) $c['id']] = $c;
    }

    // Если managerIds не заданы — показываем все, но помечаем в message
    if (!count($managerIds)) {
        foreach ($classesAll as $c) {
            if (!is_array($c) || empty($c['id'])) {
                continue;
            }
            $cid = (int) $c['id'];
            if (isset($allowedClassIds[$cid])) {
                continue;
            }
            $allowedClassIds[$cid] = true;
            $mids = array();
            if (isset($c['managerIds']) && is_array($c['managerIds'])) {
                foreach ($c['managerIds'] as $mid) {
                    $mids[] = (int) $mid;
                }
            }
            $row = array(
                'id' => $cid,
                'name' => isset($c['name']) ? (string) $c['name'] : '',
                'beginTime' => isset($c['beginTime']) ? (string) $c['beginTime'] : '',
                'status' => isset($c['status']) ? $c['status'] : null,
                'filialId' => isset($c['filialId']) ? (int) $c['filialId'] : null,
                'managerIds' => $mids,
            );
            $classesOut[] = $row;
            $classById[$cid] = $row;
        }
    }

    // Занятия только по группам тренера (не тянем всю компанию)
    $lessonsOut = array();
    $suggestedClassId = 0;
    $classIdsForLessons = array_keys($allowedClassIds);
    if (!count($classIdsForLessons) && legion_moyklass_primary_class_id() > 0) {
        $classIdsForLessons = array(legion_moyklass_primary_class_id());
    }
    // Без фильтра менеджеров и без classId — не качаем тысячи уроков
    $fetchLessons = count($managerIds) > 0 || legion_moyklass_primary_class_id() > 0 || count($classesOut) <= 5;
    if ($fetchLessons) {
        foreach ($classIdsForLessons as $cidOnly) {
            $lessons = legion_moyklass_list_lessons($today, $until, (int) $cidOnly);
            foreach ($lessons as $lesson) {
                if (!is_array($lesson)) {
                    continue;
                }
                $cid = isset($lesson['classId']) ? (int) $lesson['classId'] : (int) $cidOnly;
                $hour = legion_moyklass_lesson_hour($lesson);
                $cname = isset($classById[$cid]['name']) ? (string) $classById[$cid]['name'] : '';
                $lessonsOut[] = array(
                    'id' => isset($lesson['id']) ? (int) $lesson['id'] : (isset($lesson['lessonId']) ? (int) $lesson['lessonId'] : 0),
                    'classId' => $cid,
                    'className' => $cname,
                    'date' => isset($lesson['date']) ? (string) $lesson['date'] : '',
                    'beginTime' => isset($lesson['beginTime']) ? (string) $lesson['beginTime'] : '',
                    'endTime' => isset($lesson['endTime']) ? (string) $lesson['endTime'] : '',
                    'hour' => $hour,
                    'topic' => isset($lesson['topic']) ? (string) $lesson['topic'] : '',
                    'status' => isset($lesson['status']) ? $lesson['status'] : null,
                );
                if ($suggestedClassId === 0 && $cid > 0 && $hour === 19) {
                    $suggestedClassId = $cid;
                }
            }
        }
    }
    // Подсказка classId по beginTime группы ~19
    if ($suggestedClassId === 0) {
        foreach ($classesOut as $c) {
            $bt = isset($c['beginTime']) ? (string) $c['beginTime'] : '';
            if (preg_match('/\b19\b/', $bt) || preg_match('/19:\d{2}/', $bt)) {
                $suggestedClassId = (int) $c['id'];
                break;
            }
        }
    }
    if ($suggestedClassId === 0 && count($classesOut) === 1) {
        $suggestedClassId = (int) $classesOut[0]['id'];
    }

    $managersOut = array();
    $suggestedManagerId = 0;
    try {
        $managers = legion_moyklass_list_managers();
        foreach ($managers as $m) {
            if (!is_array($m)) {
                continue;
            }
            $mid = isset($m['id']) ? (int) $m['id'] : 0;
            $name = isset($m['name']) ? (string) $m['name'] : '';
            if ($mid <= 0) {
                continue;
            }
            $managersOut[] = array(
                'id' => $mid,
                'name' => $name,
                'isWork' => isset($m['is_work']) ? (bool) $m['is_work'] : (isset($m['isWork']) ? (bool) $m['isWork'] : null),
                'enabled' => isset($m['enabled']) ? (bool) $m['enabled'] : null,
            );
            $nNorm = function_exists('mb_strtolower')
                ? mb_strtolower($name, 'UTF-8')
                : strtolower($name);
            if ($suggestedManagerId === 0 && (
                strpos($nNorm, 'камила') !== false
                || strpos($nNorm, 'марьин') !== false
                || strpos($nNorm, 'марин') !== false
                || strpos($nNorm, 'касаткин') !== false
                || strpos($nNorm, 'kasatkin') !== false
            )) {
                $suggestedManagerId = $mid;
            }
        }
    } catch (Exception $e) {
        $managersOut = array();
    }

    $suggested = array(
        17 => $suggestedClassId,
        18 => $suggestedClassId,
        19 => $suggestedClassId,
    );
    $filterNote = count($managerIds)
        ? 'фильтр менеджеров: ' . implode(',', $managerIds)
        : 'без фильтра — выберите Касаткина в списке менеджеров';

    return array(
        'configured' => true,
        'message' => 'Касаткин · групп: ' . count($classesOut)
            . ($fetchLessons ? (', занятий: ' . count($lessonsOut)) : ', занятия не загружены (сначала привяжите менеджера)')
            . ' · ' . $filterNote,
        'classes' => $classesOut,
        'lessons' => $lessonsOut,
        'managers' => $managersOut,
        'suggestedManagerId' => $suggestedManagerId,
        'suggestedClassId' => $suggestedClassId,
        'suggestedSlots' => $suggested,
        'configClassId' => legion_moyklass_primary_class_id(),
        'configSlots' => $cfg['classIdsBySlot'],
        'coachSlug' => $cfg['coachSlug'],
        'managerIds' => $managerIds,
        'dateFrom' => $today,
        'dateTo' => $until,
    );
}

function legion_moyklass_user_map_path($coachSlug) {
    return __DIR__ . '/data/' . preg_replace('/[^a-z0-9_-]/i', '', (string) $coachSlug) . '_moyklass_users.json';
}

/** Сырой файл связок: «ФИО на сайте» → userId МойКласс. */
function legion_moyklass_user_map_raw_load($coachSlug) {
    $path = legion_moyklass_user_map_path($coachSlug);
    if (!is_file($path)) {
        return array();
    }
    $raw = @file_get_contents($path);
    $data = json_decode((string) $raw, true);
    if (!is_array($data)) {
        return array();
    }
    $out = array();
    foreach ($data as $name => $uid) {
        $uid = (int) $uid;
        $name = trim((string) $name);
        if ($name === '' || $uid <= 0) {
            continue;
        }
        $out[$name] = $uid;
    }
    return $out;
}

function legion_moyklass_user_map_load($coachSlug) {
    $cfg = legion_moyklass_config();
    $map = array();
    $src = isset($cfg['userMap']) && is_array($cfg['userMap']) ? $cfg['userMap'] : array();
    foreach (legion_moyklass_user_map_raw_load($coachSlug) as $name => $uid) {
        $src[(string) $name] = (int) $uid;
    }
    foreach ($src as $name => $uid) {
        $uid = (int) $uid;
        if ($uid <= 0) {
            continue;
        }
        foreach (legion_moyklass_name_keys((string) $name) as $nk) {
            $map[$nk] = $uid;
        }
        $raw = legion_normalize_person_name((string) $name);
        if ($raw !== '') {
            $map[$raw] = $uid;
        }
    }
    return $map;
}

function legion_moyklass_user_map_save($coachSlug, array $map) {
    $path = legion_moyklass_user_map_path($coachSlug);
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    // Схлопываем «Иванов Иван» / «Иван Иванов» и старые reverse-ключи
    $clean = legion_moyklass_user_map_compact($map);
    @file_put_contents($path, json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
}

/**
 * Канон для дедупа порядка слов: отсортированные токены после ё→е.
 * «Иван Сапрыкин» и «Сапрыкин Иван» → один ключ.
 */
function legion_moyklass_name_order_canon($name) {
    $toks = legion_moyklass_name_tokens($name);
    if (!count($toks)) {
        return '';
    }
    sort($toks);
    return implode(' ', $toks);
}

/**
 * Одна связка на человека: убираем дубли «Фамилия Имя» / «Имя Фамилия».
 * Предпочитаем имя из $preferNames (список сайта).
 */
function legion_moyklass_user_map_compact(array $map, array $preferNames = array()) {
    $preferByCanon = array();
    foreach ($preferNames as $n) {
        $n = trim((string) $n);
        $c = legion_moyklass_name_order_canon($n);
        if ($c !== '' && !isset($preferByCanon[$c])) {
            $preferByCanon[$c] = $n;
        }
    }

    $byCanon = array(); // canon => ['name'=>, 'uid'=>]
    foreach ($map as $name => $uid) {
        $name = trim((string) $name);
        $uid = (int) $uid;
        if ($name === '' || $uid <= 0) {
            continue;
        }
        $canon = legion_moyklass_name_order_canon($name);
        if ($canon === '') {
            continue;
        }
        if (!isset($byCanon[$canon])) {
            $byCanon[$canon] = array('name' => $name, 'uid' => $uid);
            continue;
        }
        // Тот же человек (другой порядок слов): оставляем первый uid
        $cur = $byCanon[$canon]['name'];
        $pick = $cur;
        if (isset($preferByCanon[$canon])) {
            $pick = $preferByCanon[$canon];
        } else {
            $curSur = legion_moyklass_parse_person_name(legion_moyklass_name_tokens($cur));
            $newSur = legion_moyklass_parse_person_name(legion_moyklass_name_tokens($name));
            $curLooks = !empty($curSur['surname']) && legion_moyklass_looks_like_surname($curSur['surname']);
            $newLooks = !empty($newSur['surname']) && legion_moyklass_looks_like_surname($newSur['surname']);
            if ($newLooks && !$curLooks) {
                $pick = $name;
            }
        }
        $byCanon[$canon]['name'] = $pick;
    }

    $out = array();
    foreach ($byCanon as $canon => $row) {
        $name = isset($preferByCanon[$canon]) ? $preferByCanon[$canon] : $row['name'];
        $out[$name] = (int) $row['uid'];
    }
    return $out;
}

/**
 * Разовая связка: ФИО с сайта = ученик МойКласс.
 * Дальше resolve берёт userId из карты без вопросов.
 */
function legion_moyklass_user_map_link($coachSlug, $boardName, $userId) {
    $boardName = trim((string) $boardName);
    $userId = (int) $userId;
    if ($boardName === '' || $userId <= 0) {
        throw new InvalidArgumentException('Нужны имя и userId');
    }
    $raw = legion_moyklass_user_map_raw_load($coachSlug);
    // Удаляем зеркальные дубли того же ФИО
    $canon = legion_moyklass_name_order_canon($boardName);
    foreach (array_keys($raw) as $existing) {
        if (legion_moyklass_name_order_canon($existing) === $canon) {
            unset($raw[$existing]);
        }
    }
    $raw[$boardName] = $userId;
    legion_moyklass_user_map_save($coachSlug, $raw);
    return array(
        'name' => $boardName,
        'userId' => $userId,
        'mapSize' => count(legion_moyklass_user_map_raw_load($coachSlug)),
    );
}

function legion_moyklass_user_map_unlink($coachSlug, $boardName) {
    $boardName = trim((string) $boardName);
    if ($boardName === '') {
        throw new InvalidArgumentException('Нужно имя');
    }
    $raw = legion_moyklass_user_map_raw_load($coachSlug);
    $canon = legion_moyklass_name_order_canon($boardName);
    $changed = false;
    foreach (array_keys($raw) as $existing) {
        if ($existing === $boardName || legion_moyklass_name_order_canon($existing) === $canon) {
            unset($raw[$existing]);
            $changed = true;
        }
    }
    if ($changed) {
        legion_moyklass_user_map_save($coachSlug, $raw);
    }
    return array(
        'name' => $boardName,
        'mapSize' => count(legion_moyklass_user_map_raw_load($coachSlug)),
    );
}

/**
 * Обзор для ручных связок: спортсмены сайта + клиенты МойКласс + карта.
 */
function legion_moyklass_links_overview($coachSlug, $forceEnrolledRefresh = true) {
    require_once __DIR__ . '/pilot_lib.php';
    require_once __DIR__ . '/board_lib.php';

    if (function_exists('set_time_limit')) {
        @set_time_limit(120);
    }

    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    if (!legion_moyklass_configured()) {
        throw new RuntimeException('МойКласс не настроен');
    }

    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) && is_array($dataset['athletes'])
        ? $dataset['athletes']
        : array();

    $boardNames = array();
    $seenExact = array();
    $seenCanon = array();
    foreach ($athletes as $a) {
        if (!is_array($a)) {
            continue;
        }
        $n = isset($a['name']) ? trim((string) $a['name']) : '';
        if ($n === '' || isset($seenExact[$n])) {
            continue;
        }
        $canon = legion_moyklass_name_order_canon($n);
        if ($canon !== '' && isset($seenCanon[$canon])) {
            continue; // тот же человек, другой порядок слов на сайте
        }
        $seenExact[$n] = true;
        if ($canon !== '') {
            $seenCanon[$canon] = $n;
        }
        $boardNames[] = $n;
    }

    // Чистим карту от старых дублей «Имя Фамилия» / «Фамилия Имя»
    $rawMap = legion_moyklass_user_map_raw_load($coachSlug);
    $compacted = legion_moyklass_user_map_compact($rawMap, $boardNames);
    if ($compacted != $rawMap) {
        legion_moyklass_user_map_save($coachSlug, $compacted);
        $rawMap = $compacted;
    }

    // Имена только из карты, которых нет на сайте (и не зеркало уже известного)
    foreach ($rawMap as $n => $_uid) {
        $n = trim((string) $n);
        if ($n === '' || isset($seenExact[$n])) {
            continue;
        }
        $canon = legion_moyklass_name_order_canon($n);
        if ($canon !== '' && isset($seenCanon[$canon])) {
            continue;
        }
        $seenExact[$n] = true;
        if ($canon !== '') {
            $seenCanon[$canon] = $n;
        }
        $boardNames[] = $n;
    }
    usort($boardNames, function ($a, $b) {
        return strcasecmp($a, $b);
    });

    // Только записанные в группу Касаткина (joins по classId)
    $enrolled = legion_moyklass_list_users_enrolled_kasatkin($forceEnrolledRefresh);
    $users = isset($enrolled['users']) ? $enrolled['users'] : array();
    $mkUsers = array();
    $byId = array();
    $mkSeenId = array();
    $mkSeenCanon = array();
    foreach ($users as $u) {
        if (!is_array($u)) {
            continue;
        }
        $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
        $name = isset($u['name']) ? trim((string) $u['name']) : '';
        if ($id <= 0 || $name === '' || isset($mkSeenId[$id])) {
            continue;
        }
        $canon = legion_moyklass_name_order_canon($name);
        if ($canon !== '' && isset($mkSeenCanon[$canon])) {
            continue;
        }
        $mkSeenId[$id] = true;
        if ($canon !== '') {
            $mkSeenCanon[$canon] = true;
        }
        $row = array('id' => $id, 'name' => $name, 'fullName' => $name);
        $mkUsers[] = $row;
        $byId[$id] = $name;
    }
    usort($mkUsers, function ($a, $b) {
        return strcasecmp($a['name'], $b['name']);
    });

    $links = array();
    $linkedCanon = array();
    foreach ($rawMap as $boardName => $uid) {
        $boardName = trim((string) $boardName);
        $uid = (int) $uid;
        if ($boardName === '' || $uid <= 0) {
            continue;
        }
        $canon = legion_moyklass_name_order_canon($boardName);
        if ($canon !== '' && isset($linkedCanon[$canon])) {
            continue;
        }
        if ($canon !== '') {
            $linkedCanon[$canon] = true;
        }
        // Показываем имя как на сайте, если есть
        $displayBoard = ($canon !== '' && isset($seenCanon[$canon])) ? $seenCanon[$canon] : $boardName;
        $mkName = isset($byId[$uid]) ? $byId[$uid] : ('#' . $uid);
        $links[] = array(
            'boardName' => $displayBoard,
            'userId' => $uid,
            'mkName' => $mkName,
            'fullName' => $mkName,
        );
    }
    usort($links, function ($a, $b) {
        return strcasecmp($a['boardName'], $b['boardName']);
    });

    $unlinked = array();
    foreach ($boardNames as $n) {
        $canon = legion_moyklass_name_order_canon($n);
        if ($canon !== '' && !empty($linkedCanon[$canon])) {
            continue;
        }
        if ($canon === '' && isset($rawMap[$n])) {
            continue;
        }
        $unlinked[] = $n;
    }

    $classIds = isset($enrolled['classIds']) ? $enrolled['classIds'] : array();
    return array(
        'boardNames' => $boardNames,
        'unlinked' => $unlinked,
        'links' => $links,
        'mkUsers' => $mkUsers,
        'classIds' => $classIds,
        'stats' => array(
            'board' => count($boardNames),
            'linked' => count($links),
            'unlinked' => count($unlinked),
            'mkUsers' => count($mkUsers),
            'classIds' => $classIds,
        ),
        'message' => 'Записаны в группы Касаткина: ' . count($mkUsers)
            . ' (групп: ' . count($classIds) . ')'
            . ', связок: ' . count($links)
            . ', без связки: ' . count($unlinked),
    );
}

/** ё/Ё → е/Е для матчинга. */
function legion_moyklass_fold_yo($name) {
    $s = (string) $name;
    if ($s === '') {
        return '';
    }
    if (function_exists('mb_strtolower')) {
        $s = str_replace(array('ё', 'Ё'), array('е', 'Е'), $s);
    } else {
        $s = str_replace(array('ё', 'Ё', "\xD1\x91", "\xD0\x81"), array('е', 'Е', 'е', 'Е'), $s);
    }
    return $s;
}

/** Нормализация ФИО для матчинга с МойКласс (ё→е, нижний регистр). */
function legion_moyklass_norm_name($name) {
    $n = legion_normalize_person_name($name);
    if ($n === '') {
        return '';
    }
    $n = legion_moyklass_fold_yo($n);
    return function_exists('mb_strtolower') ? mb_strtolower($n, 'UTF-8') : strtolower($n);
}

/** Токены ФИО после нормализации. */
function legion_moyklass_name_tokens($name) {
    $nk = legion_moyklass_norm_name($name);
    if ($nk === '') {
        return array();
    }
    $parts = preg_split('/\s+/u', $nk);
    if (!is_array($parts)) {
        return array();
    }
    $out = array();
    foreach ($parts as $p) {
        $p = trim((string) $p);
        if ($p !== '') {
            $out[] = $p;
        }
    }
    return $out;
}

/**
 * Группы полного имени и уменьшительных (Иван↔Ваня, Александр↔Саша…).
 * Отчества не используем.
 */
function legion_moyklass_given_name_groups() {
    return array(
        array('александр', 'саша', 'саня', 'шура', 'сашка', 'шурик', 'сашенька', 'санек'),
        array('александра', 'саша', 'саня', 'шура', 'сашка', 'сашенька'),
        array('алексей', 'алеша', 'лёша', 'леша', 'алёша', 'лёха', 'леха', 'лёшка'),
        array('анастасия', 'настя', 'настасья', 'ася', 'стася', 'настенька'),
        array('анатолий', 'толя', 'толик', 'толян'),
        array('андрей', 'андрюша', 'андрюха', 'дрюня'),
        array('анна', 'аня', 'анечка', 'анюта', 'нюра', 'нюша'),
        array('антон', 'антоша', 'тоша', 'антошка'),
        array('артем', 'артём', 'тема', 'тёма', 'артемка'),
        array('артём', 'артем', 'тема', 'тёма', 'артемка'),
        array('богдан', 'богдаша', 'дан'),
        array('борис', 'боря', 'боренька', 'бориска'),
        array('вадим', 'вадик', 'вадя'),
        array('валентин', 'валя', 'валек'),
        array('валентина', 'валя', 'валяша'),
        array('валерий', 'валера', 'валя'),
        array('варвара', 'варя', 'варенька'),
        array('василий', 'вася', 'васька', 'василек'),
        array('вера', 'верочка', 'верка'),
        array('виктор', 'витя', 'витька', 'витек'),
        array('виктория', 'вика', 'викуся', 'виктория'),
        array('владимир', 'вова', 'володя', 'вовка', 'владик'),
        array('владислав', 'влад', 'владик', 'слава'),
        array('всеволод', 'сева', 'севушка'),
        array('вячеслав', 'слава', 'славик'),
        array('галина', 'галя', 'галочка'),
        array('геннадий', 'гена', 'геша'),
        array('георгий', 'гоша', 'жора', 'гера', 'юра'),
        array('глеб', 'глебик'),
        array('григорий', 'гриша', 'гришка', 'гриня'),
        array('даниил', 'данил', 'даня', 'данила', 'данилко'),
        array('данил', 'даниил', 'даня', 'данила'),
        array('дарина', 'даша', 'даринка'),
        array('дарья', 'даша', 'дашенька', 'дарья'),
        array('демид', 'дема'),
        array('денис', 'дениска', 'ден'),
        array('дмитрий', 'дима', 'митя', 'димка', 'митенька'),
        array('евгений', 'женя', 'женек', 'жека'),
        array('евгения', 'женя', 'женечка'),
        array('егор', 'егорка', 'гоша'),
        array('екатерина', 'катя', 'катюша', 'катерина'),
        array('елена', 'лена', 'леночка', 'алена', 'алёна'),
        array('елизавета', 'лиза', 'лизуша', 'лизавета'),
        array('захар', 'захарка', 'захарик'),
        array('иван', 'ваня', 'ванька', 'ванечка', 'ванюша', 'ивашка', 'ванек'),
        array('игорь', 'игорек', 'гарик'),
        array('илья', 'ильюша', 'илюша', 'илюха'),
        array('инна', 'инночка'),
        array('ирина', 'ира', 'ирочка', 'иришка'),
        array('кирилл', 'кира', 'кирюша', 'кирил'),
        array('константин', 'костя', 'костик', 'константин'),
        array('ксения', 'ксюша', 'ксеша', 'ксюха'),
        array('лев', 'лёва', 'лева', 'лёвушка'),
        array('леонид', 'леня', 'лёня', 'лева'),
        array('лидия', 'лида', 'лидочка'),
        array('любовь', 'люба', 'любочка'),
        array('людмила', 'люда', 'мила', 'люся'),
        array('макар', 'макарик', 'макаша'),
        array('максим', 'макс', 'максик', 'максимка'),
        array('маргарита', 'рита', 'марго', 'рита'),
        array('марина', 'мара', 'маринка', 'мариша'),
        array('мария', 'маша', 'маруся', 'маня', 'машенька', 'маша'),
        array('матвей', 'матвейка', 'мотя'),
        array('милана', 'мила', 'милка'),
        array('мирон', 'мироша'),
        array('михаил', 'миша', 'мишка', 'мишенька', 'михаил'),
        array('надежда', 'надя', 'надежда', 'наденька'),
        array('наталья', 'наташа', 'ната', 'натали', 'наталья'),
        array('никита', 'ника', 'никитос', 'никитка'),
        array('николай', 'коля', 'колька', 'николаша', 'николка'),
        array('нина', 'ниночка', 'нинуля'),
        array('олег', 'олежка', 'лелик'),
        array('ольга', 'оля', 'олечка', 'олька'),
        array('павел', 'паша', 'павлик', 'пашка', 'паша'),
        array('петр', 'петя', 'петька', 'петруша', 'пётр'),
        array('пётр', 'петр', 'петя', 'петька', 'петруша'),
        array('полина', 'поля', 'поляша'),
        array('роман', 'рома', 'ромик', 'ромуля'),
        array('руслан', 'русик', 'русланчик'),
        array('светлана', 'света', 'лана'),
        array('святослав', 'свят', 'слава'),
        array('семен', 'сёма', 'сеня', 'сема', 'семён'),
        array('семён', 'семен', 'сёма', 'сеня', 'сема'),
        array('сергей', 'сережа', 'серёжа', 'сережка', 'серый'),
        array('софия', 'софья', 'соня', 'сонечка', 'софа'),
        array('софья', 'софия', 'соня', 'сонечка', 'софа'),
        array('степан', 'степа', 'стёпа', 'степка'),
        array('тамара', 'тома', 'томочка'),
        array('татьяна', 'таня', 'танюша', 'танька'),
        array('тимофей', 'тима', 'тимоша', 'тимоха'),
        array('тимур', 'тима', 'тимурчик'),
        array('ульяна', 'уля', 'ульяша'),
        array('федор', 'федя', 'федька', 'фёдор'),
        array('фёдор', 'федор', 'федя', 'федька'),
        array('филипп', 'филя', 'филип'),
        array('эдуард', 'эдик'),
        array('юлия', 'юля', 'юлечка', 'юлька'),
        array('юрий', 'юра', 'юрка', 'юрасик'),
        array('яков', 'яша', 'яшка'),
        array('ярослав', 'ярик', 'слава', 'ярославчик'),
    );
}

/** Id групп имени (Саша → и Александр, и Александра). */
function legion_moyklass_given_name_group_ids($given) {
    static $map = null;
    if ($map === null) {
        $map = array();
        foreach (legion_moyklass_given_name_groups() as $gi => $group) {
            if (!is_array($group) || !count($group)) {
                continue;
            }
            foreach ($group as $variant) {
                $v = legion_moyklass_norm_name($variant);
                if ($v === '') {
                    continue;
                }
                if (!isset($map[$v])) {
                    $map[$v] = array();
                }
                if (!in_array($gi, $map[$v], true)) {
                    $map[$v][] = $gi;
                }
            }
        }
    }
    $g = legion_moyklass_norm_name($given);
    if ($g === '') {
        return array();
    }
    if (!empty($map[$g])) {
        return $map[$g];
    }
    // Неизвестное имя — только точное совпадение
    return array('exact:' . $g);
}

function legion_moyklass_is_patronymic_token($token) {
    $t = legion_moyklass_norm_name($token);
    if ($t === '') {
        return false;
    }
    // Иванович / Петровна / Ильинична — отчества нам не нужны
    return (bool) preg_match('/(ович|евич|овна|евна|ична|инична)$/u', $t);
}

/** Убрать отчества из токенов ФИО. */
function legion_moyklass_tokens_without_patronymic(array $tokens) {
    $out = array();
    foreach ($tokens as $t) {
        if (legion_moyklass_is_patronymic_token($t)) {
            continue;
        }
        $out[] = $t;
    }
    return $out;
}

/** Имена считаются одним человеком: Иван↔Ваня, Саша↔Александр, префикс ≥3. */
function legion_moyklass_given_names_related($a, $b) {
    $a = legion_moyklass_norm_name($a);
    $b = legion_moyklass_norm_name($b);
    if ($a === '' || $b === '') {
        return false;
    }
    if ($a === $b) {
        return true;
    }
    $ga = legion_moyklass_given_name_group_ids($a);
    $gb = legion_moyklass_given_name_group_ids($b);
    if (count(array_intersect($ga, $gb)) > 0) {
        return true;
    }
    // Короткий префикс: «саш»/«саша», но не слишком агрессивно
    $minLen = 3;
    $la = function_exists('mb_strlen') ? mb_strlen($a, 'UTF-8') : strlen($a);
    $lb = function_exists('mb_strlen') ? mb_strlen($b, 'UTF-8') : strlen($b);
    if ($la >= $minLen && $lb >= $minLen) {
        if (function_exists('mb_strpos')) {
            if (mb_strpos($a, $b, 0, 'UTF-8') === 0 || mb_strpos($b, $a, 0, 'UTF-8') === 0) {
                return true;
            }
        } elseif (strpos($a, $b) === 0 || strpos($b, $a) === 0) {
            return true;
        }
    }
    return false;
}

/** Похоже на русскую фамилию (ов/ин/ский…), уже после ё→е. */
function legion_moyklass_looks_like_surname($token) {
    $t = legion_moyklass_norm_name($token);
    if ($t === '') {
        return false;
    }
    return (bool) preg_match(
        '/(ов|ев|ин|ын|ова|ева|ина|ына|ский|ская|цкий|цкая|енко|ук|юк|дзе)$/u',
        $t
    );
}

/**
 * Разбор: ровно одна фамилия + имя. Отчество снято.
 * Имя в список фамилий НЕ попадает — иначе тянет чужих «Вань».
 */
function legion_moyklass_parse_person_name(array $tokens) {
    $toks = legion_moyklass_tokens_without_patronymic($tokens);
    if (!count($toks)) {
        return array(
            'surname' => '',
            'surnames' => array(),
            'given' => '',
            'givens' => array(),
            'tokens' => array(),
        );
    }
    if (count($toks) === 1) {
        return array(
            'surname' => $toks[0],
            'surnames' => array($toks[0]),
            'given' => '',
            'givens' => array(),
            'tokens' => $toks,
        );
    }

    $first = $toks[0];
    $last = $toks[count($toks) - 1];
    // Клуб: чаще «Фамилия Имя». Если морфология ясно говорит обратное — берём конец.
    $surname = $first;
    if (legion_moyklass_looks_like_surname($last) && !legion_moyklass_looks_like_surname($first)) {
        $surname = $last;
    } elseif (legion_moyklass_looks_like_surname($first)) {
        $surname = $first;
    } elseif (legion_moyklass_looks_like_surname($last)) {
        $surname = $last;
    }

    $givens = array();
    foreach ($toks as $t) {
        if ($t !== $surname) {
            $givens[] = $t;
        }
    }

    return array(
        'surname' => $surname,
        'surnames' => array($surname),
        'given' => count($givens) ? $givens[0] : '',
        'givens' => $givens,
        'tokens' => $toks,
    );
}

/** Совместимость со старым API split. */
function legion_moyklass_split_surname_given(array $tokens) {
    $p = legion_moyklass_parse_person_name($tokens);
    return array(
        'surnames' => $p['surnames'],
        'givens' => $p['givens'],
        'tokens' => $p['tokens'],
    );
}

/** Расстояние Левенштейна по Unicode-символам (для кириллицы). */
function legion_moyklass_utf8_levenshtein($a, $b) {
    $a = (string) $a;
    $b = (string) $b;
    if ($a === $b) {
        return 0;
    }
    if (function_exists('mb_str_split')) {
        $aa = mb_str_split($a, 1, 'UTF-8');
        $bb = mb_str_split($b, 1, 'UTF-8');
    } else {
        $aa = preg_split('//u', $a, -1, PREG_SPLIT_NO_EMPTY);
        $bb = preg_split('//u', $b, -1, PREG_SPLIT_NO_EMPTY);
        if (!is_array($aa)) {
            $aa = array();
        }
        if (!is_array($bb)) {
            $bb = array();
        }
    }
    $n = count($aa);
    $m = count($bb);
    if ($n === 0) {
        return $m;
    }
    if ($m === 0) {
        return $n;
    }
    // Быстрый отсев: при |lenA-lenB| > 1 для опечатки в 1 букву
    if (abs($n - $m) > 1) {
        return abs($n - $m);
    }
    $prev = range(0, $m);
    for ($i = 1; $i <= $n; $i++) {
        $cur = array($i);
        for ($j = 1; $j <= $m; $j++) {
            $cost = ($aa[$i - 1] === $bb[$j - 1]) ? 0 : 1;
            $cur[$j] = min(
                $prev[$j] + 1,
                $cur[$j - 1] + 1,
                $prev[$j - 1] + $cost
            );
        }
        $prev = $cur;
    }
    return (int) $prev[$m];
}

/**
 * Фамилии совпали: ё=е, либо одна опечатка (1 буква) при длине ≥ 4.
 */
function legion_moyklass_surnames_match($a, $b) {
    $a = legion_moyklass_norm_name($a);
    $b = legion_moyklass_norm_name($b);
    if ($a === '' || $b === '') {
        return false;
    }
    if ($a === $b) {
        return true;
    }
    $la = function_exists('mb_strlen') ? mb_strlen($a, 'UTF-8') : strlen($a);
    $lb = function_exists('mb_strlen') ? mb_strlen($b, 'UTF-8') : strlen($b);
    if ($la < 4 || $lb < 4) {
        return false; // короткие — только точное
    }
    return legion_moyklass_utf8_levenshtein($a, $b) <= 1;
}

/**
 * Совпадение: 1) фамилия (ё=е / 1 опечатка), 2) имя для приоритета.
 * 0 нет, 1 только фамилия, 2 фамилия+имя, 3 полное равенство слов.
 */
function legion_moyklass_person_match_score(array $aToks, array $bToks) {
    $a = legion_moyklass_parse_person_name($aToks);
    $b = legion_moyklass_parse_person_name($bToks);
    if (!count($a['tokens']) || !count($b['tokens'])) {
        return 0;
    }

    $sa = $a['tokens'];
    $sb = $b['tokens'];
    sort($sa);
    sort($sb);
    if ($sa === $sb) {
        return 3;
    }

    // --- Шаг 1: только фамилия ---
    if ($a['surname'] === '' || $b['surname'] === '') {
        return 0;
    }
    if (!legion_moyklass_surnames_match($a['surname'], $b['surname'])) {
        // Одно слово на сайте = фамилия
        if (count($a['tokens']) === 1 && legion_moyklass_surnames_match($a['tokens'][0], $b['surname'])) {
            return 1;
        }
        if (count($b['tokens']) === 1 && legion_moyklass_surnames_match($b['tokens'][0], $a['surname'])) {
            return 1;
        }
        return 0;
    }

    // --- Шаг 2: имя (для силы совпадения, не вместо фамилии) ---
    $aGivens = $a['givens'];
    $bGivens = $b['givens'];
    if (!count($aGivens) || !count($bGivens)) {
        return 1;
    }
    foreach ($aGivens as $ag) {
        foreach ($bGivens as $bg) {
            if (legion_moyklass_given_names_related($ag, $bg)) {
                return 2;
            }
        }
    }
    return 1;
}

/**
 * Совместимость людей: сначала фамилия, потом имя.
 */
function legion_moyklass_person_soft_match(array $aToks, array $bToks) {
    return legion_moyklass_person_match_score($aToks, $bToks) >= 1;
}

/**
 * Совместимость полного/неполного ФИО (+ уменьшительные имён).
 */
function legion_moyklass_tokens_compatible(array $a, array $b) {
    return legion_moyklass_person_soft_match($a, $b);
}

/** Наборы токенов равны (порядок не важен) — автоматчинг без вопроса. */
function legion_moyklass_tokens_equal(array $a, array $b) {
    $a = legion_moyklass_tokens_without_patronymic($a);
    $b = legion_moyklass_tokens_without_patronymic($b);
    if (!count($a) || count($a) !== count($b)) {
        return false;
    }
    $sa = $a;
    $sb = $b;
    sort($sa);
    sort($sb);
    return $sa === $sb;
}

/**
 * Варианты ключа ФИО: «Иван Сапрыкин» и «Сапрыкин Иван».
 */
function legion_moyklass_name_keys($name) {
    $nk = legion_moyklass_norm_name($name);
    if ($nk === '') {
        return array();
    }
    $keys = array($nk);
    $parts = preg_split('/\s+/u', $nk);
    if (is_array($parts) && count($parts) === 2) {
        $rev = $parts[1] . ' ' . $parts[0];
        if ($rev !== $nk) {
            $keys[] = $rev;
        }
    } elseif (is_array($parts) && count($parts) >= 3) {
        // Фамилия в конце → в начало; фамилия в начале → имя+отчество + фамилия в конец
        $asLast = $parts[count($parts) - 1] . ' ' . implode(' ', array_slice($parts, 0, -1));
        $asFirst = implode(' ', array_slice($parts, 1)) . ' ' . $parts[0];
        foreach (array($asLast, $asFirst) as $alt) {
            if ($alt !== $nk && !in_array($alt, $keys, true)) {
                $keys[] = $alt;
            }
        }
    }
    return $keys;
}

function legion_moyklass_build_users_index() {
    // Индекс по ВСЕЙ компании — иначе «есть в MK, но не в joins группы» = not_found
    try {
        $users = legion_moyklass_list_company_users_cached(false);
        if (!count($users)) {
            $users = legion_moyklass_list_company_users_cached(true);
        }
    } catch (Exception $e) {
        $users = array();
    }
    // Дополняем enrolled (на случай если клиент в joins, но выпал из пагинации users)
    try {
        $enrolled = legion_moyklass_list_users_enrolled_kasatkin(false);
        $extra = isset($enrolled['users']) && is_array($enrolled['users']) ? $enrolled['users'] : array();
        if (count($extra)) {
            $seen = array();
            foreach ($users as $u) {
                if (!empty($u['id'])) {
                    $seen[(int) $u['id']] = true;
                }
            }
            foreach ($extra as $u) {
                if (!is_array($u) || empty($u['id'])) {
                    continue;
                }
                $id = (int) $u['id'];
                if ($id <= 0 || isset($seen[$id])) {
                    continue;
                }
                $users[] = $u;
                $seen[$id] = true;
            }
        }
    } catch (Exception $e) {
        // enrolled опционален
    }
    $byNorm = array();
    $byLast = array(); // только фамилия, не имя
    $byId = array();
    foreach ($users as $u) {
        if (!is_array($u)) {
            continue;
        }
        $id = isset($u['id']) ? (int) $u['id'] : (isset($u['userId']) ? (int) $u['userId'] : 0);
        $name = isset($u['name']) ? (string) $u['name'] : '';
        if ($id <= 0 || $name === '') {
            continue;
        }
        $byId[$id] = $name;
        foreach (legion_moyklass_name_keys($name) as $nk) {
            if (!isset($byNorm[$nk])) {
                $byNorm[$nk] = array();
            }
            if (!in_array($id, $byNorm[$nk], true)) {
                $byNorm[$nk][] = $id;
            }
        }
        $parsed = legion_moyklass_parse_person_name(legion_moyklass_name_tokens($name));
        $sur = isset($parsed['surname']) ? (string) $parsed['surname'] : '';
        if ($sur !== '') {
            if (!isset($byLast[$sur])) {
                $byLast[$sur] = array();
            }
            if (!in_array($id, $byLast[$sur], true)) {
                $byLast[$sur][] = $id;
            }
        }
    }
    return array('byNorm' => $byNorm, 'byLast' => $byLast, 'byId' => $byId);
}

/**
 * Кандидаты для ответа API: [{id, name}] — name всегда полное ФИО из МойКласс.
 */
function legion_moyklass_candidate_rows(array $ids, array $index) {
    $byId = isset($index['byId']) && is_array($index['byId']) ? $index['byId'] : array();
    $out = array();
    $seen = array();
    foreach ($ids as $id) {
        $id = (int) $id;
        if ($id <= 0 || isset($seen[$id])) {
            continue;
        }
        $seen[$id] = true;
        $full = isset($byId[$id]) ? trim((string) $byId[$id]) : '';
        $out[] = array(
            'id' => $id,
            'name' => $full !== '' ? $full : ('#' . $id),
            'fullName' => $full !== '' ? $full : ('#' . $id),
        );
    }
    return $out;
}

/**
 * Мягкий поиск: сначала фамилия (ё/е + 1 опечатка), имя только для сортировки.
 * Возвращает [userId => score].
 */
function legion_moyklass_soft_candidate_scores($name, array $index) {
    $boardToks = legion_moyklass_name_tokens($name);
    if (!count($boardToks)) {
        return array();
    }
    $byId = isset($index['byId']) && is_array($index['byId']) ? $index['byId'] : array();
    $byLast = isset($index['byLast']) && is_array($index['byLast']) ? $index['byLast'] : array();
    $parsed = legion_moyklass_parse_person_name($boardToks);
    $boardSur = isset($parsed['surname']) ? (string) $parsed['surname'] : '';
    if ($boardSur === '') {
        return array();
    }

    $candidateIds = array();
    // Точное попадание в индекс фамилий
    if (!empty($byLast[$boardSur])) {
        foreach ($byLast[$boardSur] as $id) {
            $candidateIds[(int) $id] = true;
        }
    }
    // Опечатка / ё-е уже в ключе, но ключи разные при 1 букве — сканируем фамилии
    foreach ($byLast as $surKey => $ids) {
        if (!is_array($ids)) {
            continue;
        }
        if (!legion_moyklass_surnames_match($boardSur, $surKey)) {
            continue;
        }
        foreach ($ids as $id) {
            $candidateIds[(int) $id] = true;
        }
    }
    if (!count($candidateIds)) {
        return array();
    }

    $scores = array();
    foreach ($candidateIds as $id => $_x) {
        $id = (int) $id;
        if ($id <= 0 || empty($byId[$id])) {
            continue;
        }
        $mkToks = legion_moyklass_name_tokens($byId[$id]);
        $score = legion_moyklass_person_match_score($boardToks, $mkToks);
        // Уже отобраны по фамилии — имя только поднимает приоритет (2 vs 1)
        if ($score < 1) {
            $score = 1;
        }
        $scores[$id] = $score;
    }
    // Не отбрасываем «только фамилия»: имя лишь сортирует список в resolve
    return $scores;
}

function legion_moyklass_soft_candidate_ids($name, array $index) {
    return array_map('intval', array_keys(legion_moyklass_soft_candidate_scores($name, $index)));
}

function legion_moyklass_resolve_user_id($name, array $map, array $index) {
    $keys = legion_moyklass_name_keys($name);
    if (!count($keys)) {
        return array('userId' => 0, 'status' => 'empty', 'candidates' => array());
    }
    foreach ($keys as $nk) {
        if (!empty($map[$nk])) {
            return array(
                'userId' => (int) $map[$nk],
                'status' => 'mapped',
                'candidates' => array(),
            );
        }
        // Старые ключи маппинга без lower/reverse
        $raw = legion_normalize_person_name($name);
        if ($raw !== '' && !empty($map[$raw])) {
            return array(
                'userId' => (int) $map[$raw],
                'status' => 'mapped',
                'candidates' => array(),
            );
        }
    }
    // Точное совпадение ключей (с учётом ё→е и перестановки)
    foreach ($keys as $nk) {
        $hits = isset($index['byNorm'][$nk]) ? $index['byNorm'][$nk] : array();
        if (count($hits) === 1) {
            return array(
                'userId' => (int) $hits[0],
                'status' => 'matched',
                'candidates' => array(),
            );
        }
        if (count($hits) > 1) {
            return array(
                'userId' => 0,
                'status' => 'ambiguous',
                'candidates' => legion_moyklass_candidate_rows($hits, $index),
            );
        }
    }

    $boardToks = legion_moyklass_name_tokens($name);
    $scores = legion_moyklass_soft_candidate_scores($name, $index);
    $softIds = array_map('intval', array_keys($scores));
    if (count($softIds) === 1) {
        $uid = (int) $softIds[0];
        $mkName = isset($index['byId'][$uid]) ? (string) $index['byId'][$uid] : '';
        $mkToks = legion_moyklass_name_tokens($mkName);
        $score = isset($scores[$uid]) ? (int) $scores[$uid] : 0;
        // Полностью одинаковый набор слов — автомат
        if ($score >= 3 || legion_moyklass_tokens_equal($boardToks, $mkToks)) {
            return array(
                'userId' => $uid,
                'status' => 'matched',
                'candidates' => array(),
            );
        }
        // Иначе спросить, показав полное ФИО из MK
        return array(
            'userId' => 0,
            'status' => 'needs_confirm',
            'candidates' => legion_moyklass_candidate_rows(array($uid), $index),
        );
    }
    if (count($softIds) > 1) {
        // Сортировка: сначала более сильные совпадения
        usort($softIds, function ($a, $b) use ($scores) {
            $sa = isset($scores[$a]) ? (int) $scores[$a] : 0;
            $sb = isset($scores[$b]) ? (int) $scores[$b] : 0;
            if ($sa !== $sb) {
                return $sb - $sa;
            }
            return $a - $b;
        });
        return array(
            'userId' => 0,
            'status' => 'ambiguous',
            'candidates' => legion_moyklass_candidate_rows(array_slice($softIds, 0, 8), $index),
        );
    }

    // Fallback: точечный поиск по компании (если нет в индексе / кэш устарел)
    try {
        $found = legion_moyklass_search_users_by_name($name, 12);
    } catch (Exception $e) {
        $found = array();
    }
    if (count($found) === 1) {
        $uid = (int) $found[0]['id'];
        $mkName = isset($found[0]['name']) ? (string) $found[0]['name'] : '';
        $mkToks = legion_moyklass_name_tokens($mkName);
        if ($uid > 0 && (legion_moyklass_tokens_equal($boardToks, $mkToks)
            || legion_moyklass_person_match_score($boardToks, $mkToks) >= 2)) {
            return array(
                'userId' => $uid,
                'status' => 'matched',
                'candidates' => array(),
            );
        }
        if ($uid > 0) {
            return array(
                'userId' => 0,
                'status' => 'needs_confirm',
                'candidates' => array(array(
                    'id' => $uid,
                    'name' => $mkName !== '' ? $mkName : ('#' . $uid),
                    'fullName' => $mkName !== '' ? $mkName : ('#' . $uid),
                )),
            );
        }
    } elseif (count($found) > 1) {
        $cands = array();
        foreach (array_slice($found, 0, 8) as $u) {
            if (!is_array($u) || empty($u['id'])) {
                continue;
            }
            $full = isset($u['fullName']) ? (string) $u['fullName'] : (isset($u['name']) ? (string) $u['name'] : '');
            $cands[] = array(
                'id' => (int) $u['id'],
                'name' => $full !== '' ? $full : ('#' . (int) $u['id']),
                'fullName' => $full !== '' ? $full : ('#' . (int) $u['id']),
            );
        }
        if (count($cands)) {
            return array(
                'userId' => 0,
                'status' => 'ambiguous',
                'candidates' => $cands,
            );
        }
    }

    return array('userId' => 0, 'status' => 'not_found', 'candidates' => array());
}

/**
 * Найти занятие группы на дату (предпочтительно начало в 19:00).
 */
function legion_moyklass_find_lesson_for_class($date, $classId, $preferHour = 19) {
    $date = preg_replace('/[^0-9\-]/', '', (string) $date);
    $classId = (int) $classId;
    $preferHour = (int) $preferHour;
    if ($date === '' || $classId <= 0) {
        return null;
    }
    $lessons = legion_moyklass_list_lessons($date, $date, $classId);
    $best = null;
    foreach ($lessons as $lesson) {
        if (!is_array($lesson)) {
            continue;
        }
        $cid = isset($lesson['classId']) ? (int) $lesson['classId'] : 0;
        if ($cid && $cid !== $classId) {
            continue;
        }
        // Жёстко только нужный день (API без date раньше отдавал старые занятия)
        $lessonDate = legion_moyklass_lesson_date($lesson);
        if ($lessonDate !== '' && $lessonDate !== $date) {
            continue;
        }
        $hour = legion_moyklass_lesson_hour($lesson);
        $id = isset($lesson['id']) ? (int) $lesson['id'] : (isset($lesson['lessonId']) ? (int) $lesson['lessonId'] : 0);
        if ($id <= 0) {
            continue;
        }
        if ($hour === $preferHour) {
            return $lesson;
        }
        if ($best === null) {
            $best = $lesson;
        }
    }
    return $best;
}

/** Запись lessonRecord уже с visit=true («был»). */
function legion_moyklass_record_is_visited(array $rec) {
    if (array_key_exists('visit', $rec)) {
        $v = $rec['visit'];
        if ($v === true || $v === 1 || $v === '1' || $v === 'true') {
            return true;
        }
        if ($v === false || $v === 0 || $v === '0' || $v === 'false' || $v === null || $v === '') {
            return false;
        }
    }
    if (!empty($rec['visited']) || !empty($rec['isVisit']) || !empty($rec['is_visit'])) {
        return true;
    }
    return false;
}

/**
 * Сверка отмеченных с МойКласс (без записи visit).
 * Показывает: найден ли ученик, есть ли запись на занятие, какое занятие.
 */
/**
 * @param array|null $peopleOverride [{name, slot?}] — если задано, не берём отметки с планшета (админ-скан)
 */
function legion_moyklass_preview_attendance($coachSlug, $date, array $peopleOverride = null) {
    require_once __DIR__ . '/board_lib.php';
    $coachSlug = trim((string) $coachSlug);
    if ($coachSlug === '') {
        $coachSlug = legion_board_trial_coach();
    }
    // Планшет тренера — только trial; админ со списком из Google — любой тренер с classId
    if ($peopleOverride === null) {
        $coachSlug = legion_board_assert_trial_coach($coachSlug);
    }
    if (!legion_moyklass_configured()) {
        throw new RuntimeException('МойКласс не настроен (api/moyklass.php)');
    }

    $classId = legion_moyklass_coach_class_id($coachSlug);
    if ($classId <= 0) {
        throw new RuntimeException(
            'Не задан classId группы МойКласс для тренера «' . $coachSlug
            . '». Укажите ID группы во вкладке админки «МойКласс».'
        );
    }

    $dateNorm = legion_board_normalize_date($date === null || $date === '' ? legion_board_today() : $date);
    if ($peopleOverride !== null) {
        $people = array();
        foreach ($peopleOverride as $p) {
            if (!is_array($p) || empty($p['name'])) {
                continue;
            }
            $people[] = array(
                'name' => trim((string) $p['name']),
                'slot' => isset($p['slot']) ? (int) $p['slot'] : 0,
            );
        }
    } else {
        $packed = legion_board_attendance_people($coachSlug, $dateNorm, null);
        $people = $packed['people'];
        $dateNorm = $packed['date'];
    }

    $empty = array(
        'ok' => false,
        'message' => 'За этот день никто не отметился',
        'ready' => 0,
        'missing' => 0,
        'classId' => $classId,
        'lessonId' => 0,
        'lesson' => null,
        'date' => $dateNorm,
        'results' => array(),
    );
    if (!count($people)) {
        return $empty;
    }

    $unique = array();
    foreach ($people as $p) {
        $nk = legion_normalize_person_name(isset($p['name']) ? $p['name'] : '');
        if ($nk === '') {
            continue;
        }
        if (!isset($unique[$nk])) {
            $unique[$nk] = $p;
        }
    }
    $people = array_values($unique);

    $lesson = legion_moyklass_find_lesson_for_class($dateNorm, $classId, 19);
    $lessonInfo = null;
    $lessonId = 0;
    $recordByUser = array();
    if ($lesson) {
        $lessonId = isset($lesson['id']) ? (int) $lesson['id'] : (isset($lesson['lessonId']) ? (int) $lesson['lessonId'] : 0);
        $beginRaw = isset($lesson['beginTime']) ? (string) $lesson['beginTime'] : '';
        $endRaw = isset($lesson['endTime']) ? (string) $lesson['endTime'] : '';
        $begin = preg_match('/(\d{1,2}:\d{2})/', $beginRaw, $bm) ? $bm[1] : $beginRaw;
        $end = preg_match('/(\d{1,2}:\d{2})/', $endRaw, $em) ? $em[1] : $endRaw;
        $topic = isset($lesson['topic']) ? (string) $lesson['topic'] : '';
        $lessonDate = legion_moyklass_lesson_date($lesson);
        if ($lessonDate === '') {
            $lessonDate = $dateNorm;
        }
        $className = '';
        try {
            $classes = legion_moyklass_list_classes();
            foreach ($classes as $c) {
                if (is_array($c) && isset($c['id']) && (int) $c['id'] === $classId) {
                    $className = isset($c['name']) ? (string) $c['name'] : '';
                    break;
                }
            }
        } catch (Exception $e) {
            $className = '';
        }
        $lessonLabel = trim(
            ($className !== '' ? $className : ('группа ' . $classId))
            . ' · ' . $lessonDate
            . ($begin !== '' ? (' ' . $begin) : ' 19:00')
            . ($end !== '' ? ('–' . $end) : '')
        );
        $lessonInfo = array(
            'id' => $lessonId,
            'classId' => $classId,
            'className' => $className,
            'date' => $lessonDate,
            'beginTime' => $begin,
            'endTime' => $end,
            'topic' => $topic,
            'label' => $lessonLabel,
        );
        if ($lessonId > 0) {
            $records = legion_moyklass_list_lesson_records($lessonId);
            foreach ($records as $rec) {
                if (!is_array($rec)) {
                    continue;
                }
                $uid = isset($rec['userId']) ? (int) $rec['userId'] : 0;
                $rid = isset($rec['id']) ? (int) $rec['id'] : (isset($rec['lessonRecordId']) ? (int) $rec['lessonRecordId'] : 0);
                if ($uid > 0 && $rid > 0) {
                    $recordByUser[$uid] = array(
                        'id' => $rid,
                        'visit' => legion_moyklass_record_is_visited($rec),
                    );
                }
            }
        }
    }

    $index = legion_moyklass_build_users_index();
    $map = legion_moyklass_user_map_load($coachSlug);
    $results = array();
    $ready = 0;
    $already = 0;
    $missing = 0;
    $needPay = 0;

    // Сначала резолвим userId: карта → журнал занятия (Миша↔Михаил) → общий индекс
    $resolvedPeople = array();
    $uidList = array();
    foreach ($people as $p) {
        $name = isset($p['name']) ? (string) $p['name'] : '';
        $resolved = legion_moyklass_resolve_user_id($name, $map, $index);
        $uid = (int) $resolved['userId'];
        // Если связка/поиск дали id без записи на ЭТО занятие — сначала ищем тёзку в журнале
        // (типично: в таблице «Михаил», в MK на уроке «Миша»)
        $needRoster = ($uid <= 0)
            || ($uid > 0 && $lessonId > 0 && empty($recordByUser[$uid]));
        if ($needRoster && count($recordByUser)) {
            $roster = legion_moyklass_resolve_against_roster($name, $recordByUser, $index);
            $rosterUid = (int) $roster['userId'];
            if ($rosterUid > 0) {
                $resolved = $roster;
                $uid = $rosterUid;
            } elseif ($uid <= 0 && !empty($roster['candidates'])) {
                $resolved = $roster;
            }
        }
        // Точечная проверка журнала: пагинация списка могла не отдать ученика
        if ($uid > 0 && $lessonId > 0 && empty($recordByUser[$uid])) {
            $foundRec = legion_moyklass_find_lesson_record($lessonId, $uid);
            if ($foundRec) {
                $recordByUser[$uid] = array(
                    'id' => (int) $foundRec['id'],
                    'visit' => !empty($foundRec['visit']),
                );
            }
        }
        $resolvedPeople[] = array(
            'person' => $p,
            'resolved' => $resolved,
        );
        if ($uid > 0) {
            $uidList[] = $uid;
        }
    }
    $subsByUser = array();
    try {
        $subsByUser = legion_moyklass_subscriptions_best_by_user($uidList, array(
            'classId' => $classId,
            'date' => $dateNorm,
        ));
    } catch (Exception $e) {
        $subsByUser = array();
    }
    $typesPack = legion_moyklass_subscription_types_load();
    $payTypes = isset($typesPack['types']) ? $typesPack['types'] : array();
    $payTypesReady = false;
    foreach ($payTypes as $t) {
        if (!empty($t['id'])) {
            $payTypesReady = true;
            break;
        }
    }
    // Пока в кэше только seed без id MK — один раз тянем виды с API
    if (!$payTypesReady && legion_moyklass_configured()) {
        try {
            $synced = legion_moyklass_sync_subscription_types();
            if (!empty($synced['types']) && is_array($synced['types'])) {
                $payTypes = $synced['types'];
                $payTypesReady = true;
            }
        } catch (Exception $e) {
            // оставляем seed — в UI будет предупреждение
        }
    }
    $payTypesOut = array();
    foreach ($payTypes as $t) {
        if (!is_array($t)) {
            continue;
        }
        if (!empty($t['id'])) {
            $payTypesOut[] = $t;
        }
    }
    if (!count($payTypesOut)) {
        $payTypesOut = $payTypes;
        $payTypesReady = false;
    }

    foreach ($resolvedPeople as $pack) {
        $p = $pack['person'];
        $resolved = $pack['resolved'];
        $slot = isset($p['slot']) ? (int) $p['slot'] : 0;
        $row = array(
            'name' => $p['name'],
            'slot' => $slot,
            'userId' => 0,
            'mkName' => '',
            'lessonId' => $lessonId,
            'classId' => $classId,
            'lessonLabel' => $lessonInfo ? $lessonInfo['label'] : '',
            'status' => 'pending',
            'message' => '',
            'canExport' => false,
            'payStatus' => 'unknown',
            'sub' => null,
            'needPayment' => false,
        );

        if (!$lessonInfo || $lessonId <= 0) {
            $row['status'] = 'no_lesson';
            $row['message'] = 'Нет занятия МойКласс на ' . $dateNorm . ' (группа ' . $classId . ', 19:00)';
            $missing++;
            $results[] = $row;
            continue;
        }

        $uid = (int) $resolved['userId'];
        $cands = isset($resolved['candidates']) && is_array($resolved['candidates'])
            ? $resolved['candidates']
            : array();
        if ($uid <= 0) {
            $row['status'] = $resolved['status'];
            $row['candidates'] = $cands;
            if ($resolved['status'] === 'needs_confirm' && count($cands) === 1) {
                $full = !empty($cands[0]['fullName']) ? $cands[0]['fullName'] : $cands[0]['name'];
                $row['mkName'] = $full;
                $row['message'] = 'В МойКласс полное ФИО: «' . $full . '» — это он?';
            } elseif ($resolved['status'] === 'ambiguous') {
                $names = array();
                foreach ($cands as $c) {
                    $n = !empty($c['fullName']) ? $c['fullName'] : (isset($c['name']) ? $c['name'] : '');
                    if ($n !== '') {
                        $names[] = $n;
                    }
                }
                $row['message'] = 'Несколько в МойКласс — выберите полное ФИО'
                    . (count($names) ? (': ' . implode('; ', array_slice($names, 0, 4))) : '');
            } else {
                $row['message'] = 'Ученик не найден в МойКласс';
            }
            $missing++;
            $results[] = $row;
            continue;
        }

        $row['userId'] = $uid;
        $row['mkName'] = isset($index['byId'][$uid]) ? (string) $index['byId'][$uid] : '';
        if ($row['mkName'] === '') {
            try {
                $u = legion_moyklass_get_user($uid);
                $row['mkName'] = !empty($u['name']) ? (string) $u['name'] : '';
                if ($row['mkName'] !== '') {
                    $index['byId'][$uid] = $row['mkName'];
                }
            } catch (Exception $e) {
                $row['mkName'] = '';
            }
        }

        $sub = isset($subsByUser[$uid]) ? $subsByUser[$uid] : null;
        if ($sub) {
            unset($sub['_score']);
            $row['sub'] = $sub;
        }

        if (empty($recordByUser[$uid])) {
            // Ученик есть в MK / в группе, но ещё не в журнале этого занятия —
            // при заносе создадим lessonRecord (частый кейс разовых / новых).
            $row['status'] = 'ready';
            $row['canExport'] = true;
            $row['willCreateRecord'] = true;
            $row['lessonRecordId'] = 0;
            $left = $sub && isset($sub['left']) ? (int) $sub['left'] : 0;
            $isUnpaid = $sub && !empty($sub['unpaid']);
            $mkTail = $row['mkName'] !== ''
                ? (' · MK: ' . $row['mkName'] . ' #' . $uid)
                : (' · MK #' . $uid);
            if ($left > 0 && !$isUnpaid) {
                $row['payStatus'] = 'abonement';
                $row['needPayment'] = false;
                $row['message'] = 'Нет в журнале занятия — добавим и отметим'
                    . ($sub && $sub['deductLabel'] !== '' ? (' · ' . $sub['deductLabel']) : '')
                    . ' · ' . $lessonInfo['label']
                    . $mkTail;
            } else {
                $row['payStatus'] = 'need_pay';
                $row['needPayment'] = true;
                $needPay++;
                $row['message'] = 'Нет в журнале занятия — добавим при заносе; выберите оплату или Д'
                    . ' · ' . $lessonInfo['label']
                    . $mkTail;
            }
            $ready++;
            $results[] = $row;
            continue;
        }

        $recMeta = $recordByUser[$uid];
        $row['lessonRecordId'] = (int) $recMeta['id'];
        if (!empty($recMeta['visit'])) {
            $row['status'] = 'already';
            $row['canExport'] = false;
            $row['payStatus'] = 'done';
            $row['message'] = 'Уже отмечен «был» · ' . $lessonInfo['label']
                . ($row['mkName'] !== '' ? (' · MK: ' . $row['mkName'] . ' #' . $uid) : '');
            $already++;
            $results[] = $row;
            continue;
        }

        $row['status'] = 'ready';
        $row['canExport'] = true;
        $left = $sub && isset($sub['left']) ? (int) $sub['left'] : 0;
        $isUnpaid = $sub && !empty($sub['unpaid']);
        $mkTail = $row['mkName'] !== '' ? (' · MK: ' . $row['mkName']) : '';
        if ($left > 0 && !$isUnpaid) {
            $row['payStatus'] = 'abonement';
            $row['needPayment'] = false;
            $row['message'] = ($sub['deductLabel'] !== '' ? $sub['deductLabel'] : 'Списание с абонемента')
                . ' · ' . $lessonInfo['label']
                . $mkTail;
        } else {
            $row['payStatus'] = 'need_pay';
            $row['needPayment'] = true;
            $needPay++;
            if ($isUnpaid) {
                $ul = !empty($sub['unpaidLabel']) ? $sub['unpaidLabel'] : '';
                $row['message'] = 'Абонемент не оплачен'
                    . ($ul !== '' ? (' (' . $ul . ')') : '')
                    . ' — выберите разовое / аб или Д'
                    . ' · ' . $lessonInfo['label']
                    . $mkTail;
            } elseif ($sub && !empty($sub['skipReason'])) {
                $ul = !empty($sub['unpaidLabel']) ? $sub['unpaidLabel'] : '';
                $row['message'] = 'Абонемент в MK не списываем: ' . $sub['skipReason']
                    . ($ul !== '' ? (' · ' . $ul) : '')
                    . ' — выберите оплату или Д'
                    . ' · ' . $lessonInfo['label']
                    . $mkTail;
            } else {
                $row['message'] = 'Нет активного абонемента — выберите оплату (разовое / аб) или Д'
                    . ' · ' . $lessonInfo['label']
                    . $mkTail;
            }
        }
        $ready++;
        $results[] = $row;
    }

    $msg = $lessonInfo
        ? ('Сверка: к отправке ' . $ready
            . ($already ? (', уже отмечены ' . $already) : '')
            . ($needPay ? (', нужна оплата ' . $needPay) : '')
            . ($missing ? (', проблем ' . $missing) : '')
            . ' · ' . $lessonInfo['label'])
        : ('Нет занятия МойКласс на ' . $dateNorm . ' для classId=' . $classId);

    return array(
        'ok' => $ready > 0 && $missing === 0,
        'message' => $msg,
        'ready' => $ready,
        'already' => $already,
        'missing' => $missing,
        'needPay' => $needPay,
        'classId' => $classId,
        'lessonId' => $lessonId,
        'lesson' => $lessonInfo,
        'date' => $dateNorm,
        'paymentTypes' => $payTypesOut,
        'paymentTypesReady' => $payTypesReady,
        'results' => $results,
    );
}

/**
 * Админ-скан: Google за день → сверка с MK + предложения оплаты.
 */
function legion_moyklass_admin_scan($coachSlug, $date) {
    require_once __DIR__ . '/board_lib.php';
    $coachSlug = trim((string) $coachSlug);
    if ($coachSlug === '') {
        $coachSlug = legion_board_trial_coach();
    }
    $dateNorm = legion_board_normalize_date($date === null || $date === '' ? legion_board_today() : $date);

    $sheets = legion_board_sheets_day_marks($dateNorm);
    if (empty($sheets['ok'])) {
        throw new RuntimeException(isset($sheets['message']) ? $sheets['message'] : 'Google Sheets недоступен');
    }
    $sheetRows = isset($sheets['results']) && is_array($sheets['results']) ? $sheets['results'] : array();
    if (!count($sheetRows)) {
        return array(
            'ok' => false,
            'message' => 'В Google за ' . $dateNorm . ' нет отметок',
            'date' => $dateNorm,
            'source' => isset($sheets['source']) ? $sheets['source'] : '',
            'ready' => 0,
            'needPay' => 0,
            'needLink' => 0,
            'missing' => 0,
            'already' => 0,
            'paymentTypes' => array(),
            'paymentTypesReady' => false,
            'results' => array(),
            'lesson' => null,
            'classId' => legion_moyklass_primary_class_id(),
            'lessonId' => 0,
        );
    }

    $people = array();
    $sheetByName = array();
    foreach ($sheetRows as $sr) {
        $name = isset($sr['name']) ? trim((string) $sr['name']) : '';
        if ($name === '') {
            continue;
        }
        $people[] = array('name' => $name, 'slot' => 0);
        $sheetByName[$name] = $sr;
    }

    $classId = legion_moyklass_coach_class_id($coachSlug);
    if ($classId <= 0) {
        $results = array();
        foreach ($sheetRows as $sr) {
            $name = isset($sr['name']) ? trim((string) $sr['name']) : '';
            if ($name === '') {
                continue;
            }
            $mark = isset($sr['mark']) ? (string) $sr['mark'] : '';
            $parsed = isset($sr['parsed']) && is_array($sr['parsed'])
                ? $sr['parsed']
                : legion_board_parse_sheet_mark($mark);
            $results[] = array(
                'name' => $name,
                'slot' => 0,
                'userId' => 0,
                'mkName' => '',
                'status' => 'mk_pending',
                'message' => 'Таблица: ' . $mark
                    . ' · Укажите classId группы MK для этого тренера в админке',
                'canExport' => false,
                'payStatus' => 'unknown',
                'needPayment' => false,
                'sheetMark' => $mark,
                'sheetParsed' => $parsed,
                'suggestedDebt' => !empty($parsed['isDebt']) || !empty($sr['isDebt']),
                'suggestedSubscriptionId' => 0,
                'suggestedPaymentLabel' => '',
            );
        }
        return array(
            'ok' => false,
            'message' => 'Google: ' . count($results) . ' отметок · нет classId группы для «'
                . $coachSlug . '»',
            'date' => $dateNorm,
            'source' => isset($sheets['source']) ? $sheets['source'] : 'sheets',
            'sheetsMessage' => isset($sheets['message']) ? $sheets['message'] : '',
            'ready' => 0,
            'needPay' => 0,
            'needLink' => count($results),
            'missing' => count($results),
            'already' => 0,
            'paymentTypes' => array(),
            'paymentTypesReady' => false,
            'results' => $results,
            'lesson' => null,
            'classId' => 0,
            'lessonId' => 0,
            'coachClassId' => 0,
        );
    }

    $preview = legion_moyklass_preview_attendance($coachSlug, $dateNorm, $people);
    $preview['coachClassId'] = $classId;
    $types = isset($preview['paymentTypes']) && is_array($preview['paymentTypes'])
        ? $preview['paymentTypes']
        : array();
    $typeByPrice = array();
    foreach ($types as $t) {
        if (!is_array($t) || empty($t['id'])) {
            continue;
        }
        $price = isset($t['price']) ? (int) $t['price'] : 0;
        if ($price > 0 && !isset($typeByPrice[$price])) {
            $typeByPrice[$price] = $t;
        }
    }

    $needLink = 0;
    $results = array();
    foreach (isset($preview['results']) ? $preview['results'] : array() as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = isset($row['name']) ? (string) $row['name'] : '';
        $sr = isset($sheetByName[$name]) ? $sheetByName[$name] : array();
        $mark = isset($sr['mark']) ? (string) $sr['mark'] : '';
        $parsed = isset($sr['parsed']) && is_array($sr['parsed'])
            ? $sr['parsed']
            : legion_board_parse_sheet_mark($mark);
        $row['sheetMark'] = $mark;
        $row['sheetParsed'] = $parsed;
        $row['suggestedDebt'] = !empty($parsed['isDebt']) || !empty($sr['isDebt']);
        $row['suggestedSubscriptionId'] = 0;
        $amount = isset($sr['amount']) ? (int) $sr['amount'] : (int) $parsed['amount'];
        if ($amount <= 0 && !empty($parsed['amount'])) {
            $amount = (int) $parsed['amount'];
        }
        if ($amount > 0 && isset($typeByPrice[$amount])) {
            $row['suggestedSubscriptionId'] = (int) $typeByPrice[$amount]['id'];
            $row['suggestedPaymentLabel'] = isset($typeByPrice[$amount]['label'])
                ? $typeByPrice[$amount]['label']
                : ($amount . '₽');
        } else {
            $row['suggestedPaymentLabel'] = '';
        }
        // Разовое / Д из таблицы → оплата только если в MK нечего списывать.
        // Если АБ уже есть (как у Величко 7/8) — не форсим продажу: иначе API-ошибка
        // на лишнем «Разовом», а отметка с живого АБ не уходит.
        $hasCoverableAb = empty($row['needPayment'])
            && (isset($row['payStatus']) ? $row['payStatus'] === 'abonement' : false);
        if (!$hasCoverableAb && !empty($row['suggestedSubscriptionId']) && ($parsed['kind'] === 'pay')) {
            if (empty($row['needPayment'])) {
                $preview['needPay'] = isset($preview['needPay']) ? ((int) $preview['needPay'] + 1) : 1;
            }
            $row['needPayment'] = true;
            $row['payStatus'] = 'need_pay';
        }
        if (!$hasCoverableAb && !empty($row['suggestedDebt'])) {
            if (empty($row['needPayment'])) {
                $preview['needPay'] = isset($preview['needPay']) ? ((int) $preview['needPay'] + 1) : 1;
            }
            $row['needPayment'] = true;
            $row['payStatus'] = 'need_pay';
        }
        if (in_array(isset($row['status']) ? $row['status'] : '', array('needs_confirm', 'ambiguous', 'not_found'), true)) {
            $needLink++;
        }
        if ($mark !== '') {
            $extra = 'Таблица: ' . $mark;
            if (!empty($row['message'])) {
                $row['message'] = $extra . ' · ' . $row['message'];
            } else {
                $row['message'] = $extra;
            }
        }
        $results[] = $row;
    }

    $preview['results'] = $results;
    $preview['source'] = isset($sheets['source']) ? $sheets['source'] : 'sheets';
    $preview['sheetsMessage'] = isset($sheets['message']) ? $sheets['message'] : '';
    $preview['needLink'] = $needLink;
    $preview['ok'] = !empty($preview['ready']) && $needLink === 0;
    $baseMsg = isset($preview['message']) ? $preview['message'] : '';
    $preview['message'] = 'Google: ' . count($sheetRows) . ' отметок'
        . ($needLink ? (', подвязать ' . $needLink) : '')
        . ($baseMsg !== '' ? (' · ' . $baseMsg) : '');
    return $preview;
}

/**
 * Занос: visit + опциональная продажа абонемента/разового.
 * $payments: [{ name, subscriptionId, debt? }]
 * $peopleOverride: список ФИО (из Google), иначе отметки с планшета.
 */
function legion_moyklass_export_attendance($coachSlug, $date, array $payments = array(), array $peopleOverride = null) {
    $preview = legion_moyklass_preview_attendance($coachSlug, $date, $peopleOverride);
    $classId = isset($preview['classId']) ? (int) $preview['classId'] : 0;
    $lessonId = isset($preview['lessonId']) ? (int) $preview['lessonId'] : 0;
    $dateNorm = isset($preview['date']) ? (string) $preview['date'] : '';
    $lessonLabel = (isset($preview['lesson']) && is_array($preview['lesson']) && !empty($preview['lesson']['label']))
        ? (string) $preview['lesson']['label']
        : 'группа 19:00';

    $payByName = array();
    foreach ($payments as $p) {
        if (!is_array($p) || empty($p['name'])) {
            continue;
        }
        $payByName[trim((string) $p['name'])] = $p;
    }

    $typesPack = legion_moyklass_subscription_types_load();
    $typeById = array();
    foreach (isset($typesPack['types']) ? $typesPack['types'] : array() as $t) {
        if (!empty($t['id'])) {
            $typeById[(int) $t['id']] = $t;
        }
    }
    // Если в кэше ещё seed (id=0) — тянем виды с API, иначе sell уйдёт с неверной ценой/типом
    if (!count($typeById) && legion_moyklass_configured()) {
        try {
            $synced = legion_moyklass_sync_subscription_types();
            foreach (isset($synced['types']) ? $synced['types'] : array() as $t) {
                if (is_array($t) && !empty($t['id'])) {
                    $typeById[(int) $t['id']] = $t;
                }
            }
        } catch (Exception $e) {
            // ниже упадём на конкретной продаже с понятной ошибкой
        }
    }

    if (!count($preview['results'])) {
        return array(
            'ok' => false,
            'message' => isset($preview['message']) ? $preview['message'] : 'Некого заносить',
            'marked' => 0,
            'sold' => 0,
            'missing' => 0,
            'errors' => 0,
            'classId' => $classId,
            'lessonId' => $lessonId,
            'date' => $dateNorm,
            'results' => array(),
        );
    }

    if ($lessonId <= 0) {
        return array(
            'ok' => false,
            'message' => isset($preview['message']) ? $preview['message'] : 'Нет занятия',
            'marked' => 0,
            'sold' => 0,
            'missing' => isset($preview['missing']) ? (int) $preview['missing'] : 0,
            'errors' => 0,
            'classId' => $classId,
            'lessonId' => 0,
            'date' => $dateNorm,
            'results' => $preview['results'],
        );
    }

    $rawMap = legion_moyklass_user_map_raw_load($coachSlug);
    $mapDirty = false;
    $results = array();
    $marked = 0;
    $sold = 0;
    $already = 0;
    $errors = 0;
    $missing = 0;

    foreach ($preview['results'] as $row) {
        if (!is_array($row)) {
            continue;
        }
        $status = isset($row['status']) ? (string) $row['status'] : '';
        if ($status === 'already') {
            $row['message'] = 'Уже отмечен · ' . $lessonLabel;
            $results[] = $row;
            $already++;
            continue;
        }
        if ($status !== 'ready') {
            $results[] = $row;
            $missing++;
            continue;
        }
        $uid = isset($row['userId']) ? (int) $row['userId'] : 0;
        $rid = isset($row['lessonRecordId']) ? (int) $row['lessonRecordId'] : 0;
        $name = isset($row['name']) ? (string) $row['name'] : '';
        if ($uid > 0 && $name !== '' && empty($rawMap[$name])) {
            $rawMap[$name] = $uid;
            $mapDirty = true;
        }

        $pay = isset($payByName[$name]) ? $payByName[$name] : array();
        $sellId = isset($pay['subscriptionId']) ? (int) $pay['subscriptionId'] : 0;
        $isDebt = !empty($pay['debt']);
        $needPay = !empty($row['needPayment']);
        $sellNote = '';

        // Без абонемента обязателен выбор оплаты или Д
        if ($needPay && $sellId <= 0 && !$isDebt) {
            $row['status'] = 'need_pay';
            $row['message'] = 'Не выбрана оплата';
            $row['canExport'] = false;
            $results[] = $row;
            $missing++;
            continue;
        }

        // Как админ в MK: сначала платёж/продажа АБ, потом запись на занятие и отметка
        if ($sellId > 0 && $uid > 0) {
            $type = isset($typeById[$sellId]) ? $typeById[$sellId] : array();
            $price = 0;
            if (isset($pay['price']) && (float) $pay['price'] > 0) {
                $price = (float) $pay['price'];
            } elseif (isset($type['price'])) {
                $price = (float) $type['price'];
            }
            if ($price <= 0) {
                $row['status'] = 'error';
                $row['message'] = 'Неизвестна цена вида абонемента #' . $sellId . ' — обновите список АБ';
                $row['canExport'] = false;
                $results[] = $row;
                $errors++;
                continue;
            }
            try {
                legion_moyklass_sell_subscription($uid, $sellId, array(
                    'date' => $dateNorm !== '' ? $dateNorm : date('Y-m-d'),
                    'price' => $price,
                    'classId' => $classId,
                    'comment' => 'Админ Легион · ' . $name,
                ));
                $sold++;
                $sellNote = ' · продано: ' . (isset($type['label']) ? $type['label'] : ('#' . $sellId));
            } catch (Exception $e) {
                $row['status'] = 'error';
                $row['message'] = 'Оплата не прошла: ' . $e->getMessage();
                $row['canExport'] = false;
                $results[] = $row;
                $errors++;
                continue;
            }
        } elseif ($isDebt) {
            $sellNote = ' · Д (без продажи)';
        }

        if ($rid <= 0 && $uid > 0 && $lessonId > 0) {
            try {
                $ensured = legion_moyklass_ensure_lesson_record($lessonId, $uid);
                $rid = isset($ensured['id']) ? (int) $ensured['id'] : 0;
                $row['lessonRecordId'] = $rid;
                if (!empty($ensured['visit'])) {
                    $row['status'] = 'already';
                    $row['message'] = 'Уже отмечен «был»' . $sellNote . ' · ' . $lessonLabel;
                    $row['canExport'] = false;
                    $results[] = $row;
                    $already++;
                    continue;
                }
            } catch (Exception $e) {
                $row['status'] = 'no_record';
                $row['message'] = 'Не удалось добавить на занятие: ' . $e->getMessage() . $sellNote;
                $row['canExport'] = false;
                $results[] = $row;
                $missing++;
                continue;
            }
        }
        if ($rid <= 0) {
            $row['status'] = 'no_record';
            $row['message'] = 'Нет записи на занятие' . $sellNote;
            $row['canExport'] = false;
            $results[] = $row;
            $missing++;
            continue;
        }

        try {
            legion_moyklass_patch_lesson_record($rid, array('visit' => true));
            $row['status'] = 'visit';
            $base = !empty($row['sub']['deductLabel']) && $sellId <= 0 && !$isDebt
                ? $row['sub']['deductLabel']
                : 'Отмечен «был»';
            $row['message'] = $base . $sellNote . ' · ' . $lessonLabel;
            $row['canExport'] = false;
            $results[] = $row;
            $marked++;
        } catch (Exception $e) {
            $row['status'] = 'error';
            $row['message'] = $e->getMessage() . $sellNote;
            $row['canExport'] = false;
            $results[] = $row;
            $errors++;
        }
    }

    if ($mapDirty) {
        legion_moyklass_user_map_save($coachSlug, $rawMap);
    }

    if ($marked === 0 && $already > 0 && $errors === 0 && $missing === 0) {
        $doneMsg = 'Отправка не нужна: все уже отмечены в МойКласс (' . $already . ') · ' . $lessonLabel;
        $ok = true;
    } elseif ($marked > 0 && $errors === 0) {
        $doneMsg = 'Отправка завершена: отмечено ' . $marked
            . ($sold ? (', продаж ' . $sold) : '')
            . ($already ? (', уже были ' . $already) : '')
            . ($missing ? (', пропущено ' . $missing) : '')
            . ' · ' . $lessonLabel;
        $ok = $missing === 0;
    } else {
        $doneMsg = 'МойКласс: отмечено ' . $marked
            . ($sold ? (', продаж ' . $sold) : '')
            . ', уже были ' . $already
            . ', пропущено ' . $missing
            . ', ошибок ' . $errors
            . ' · ' . $lessonLabel;
        $ok = false;
    }

    return array(
        'ok' => $ok,
        'done' => $marked > 0 || ($already > 0 && $errors === 0),
        'message' => $doneMsg,
        'marked' => $marked,
        'sold' => $sold,
        'already' => $already,
        'missing' => $missing,
        'errors' => $errors,
        'date' => $dateNorm,
        'classId' => $classId,
        'lessonId' => $lessonId,
        'lesson' => isset($preview['lesson']) ? $preview['lesson'] : null,
        'results' => $results,
    );
}

/**
 * Подтянуть остатки абонементов из МойКласс в board_subscriptions.
 */
function legion_moyklass_sync_subscriptions($coachSlug) {
    require_once __DIR__ . '/board_lib.php';
    require_once __DIR__ . '/board_subscriptions_lib.php';
    require_once __DIR__ . '/pilot_lib.php';

    $coachSlug = legion_board_assert_trial_coach($coachSlug);
    if (!legion_moyklass_configured()) {
        throw new RuntimeException('МойКласс не настроен (api/moyklass.php)');
    }

    $dataset = legion_pilot_dataset_for_api($coachSlug, array(
        'includeArchivedList' => false,
        'includeHistory' => false,
        'includeAchievements' => false,
        'recomputeAchievements' => false,
    ));
    $athletes = isset($dataset['athletes']) ? $dataset['athletes'] : array();
    $index = legion_moyklass_build_users_index();
    $map = legion_moyklass_user_map_load($coachSlug);
    $rawMap = legion_moyklass_user_map_raw_load($coachSlug);
    $subs = legion_moyklass_list_subscriptions();

    // Только оплаченные действующие аб на userId
    $bestByUser = array();
    $today = date('Y-m-d');
    foreach ($subs as $sub) {
        if (!is_array($sub)) {
            continue;
        }
        $uid = isset($sub['userId']) ? (int) $sub['userId'] : 0;
        if ($uid <= 0) {
            continue;
        }
        if (!legion_moyklass_subscription_is_coverable($sub, $today)) {
            continue;
        }
        $visitCount = isset($sub['visitCount']) ? (int) $sub['visitCount'] : 0;
        $visited = legion_moyklass_subscription_visited_count($sub);
        $left = max(0, $visitCount - $visited);
        $end = isset($sub['endDate']) ? (string) $sub['endDate'] : '';
        $score = $left * 100000 + ($end ? (int) strtotime($end) : 0);
        if (!isset($bestByUser[$uid]) || $score > $bestByUser[$uid]['_score']) {
            $bestByUser[$uid] = array(
                '_score' => $score,
                'used' => $visited,
                'total' => $visitCount,
                'left' => $left,
                'endDate' => $end,
                'beginDate' => isset($sub['beginDate']) ? (string) $sub['beginDate'] : '',
                'statusId' => isset($sub['statusId']) ? (int) $sub['statusId'] : 0,
                'payed' => !empty($sub['payed']),
            );
        }
    }

    $pdo = legion_board_subs_pdo();
    $updated = 0;
    $skipped = 0;
    $details = array();
    $mapDirty = false;

    foreach ($athletes as $a) {
        if (!is_array($a) || empty($a['name']) || empty($a['id'])) {
            continue;
        }
        $name = (string) $a['name'];
        $athleteId = (int) $a['id'];
        $resolved = legion_moyklass_resolve_user_id($name, $map, $index);
        $uid = (int) $resolved['userId'];
        if ($uid <= 0) {
            $skipped++;
            $details[] = array('name' => $name, 'status' => $resolved['status']);
            continue;
        }
        // Автосвязка только при точном совпадении; мягкие — через «это он?»
        if (($resolved['status'] === 'matched' || $resolved['status'] === 'mapped')
            && empty($rawMap[$name])) {
            $rawMap[$name] = $uid;
            $mapDirty = true;
        }
        if (!isset($bestByUser[$uid])) {
            $skipped++;
            $details[] = array('name' => $name, 'userId' => $uid, 'status' => 'no_sub');
            continue;
        }
        $sub = $bestByUser[$uid];
        $used = (int) $sub['used'];
        $total = (int) $sub['total'];
        $mark = $total > 0 ? ($used . '/' . $total) : '';
        legion_board_subs_upsert($pdo, $coachSlug, $athleteId, $used, $total, '', false, $mark, null);
        $updated++;
        $details[] = array(
            'name' => $name,
            'userId' => $uid,
            'status' => 'ok',
            'used' => $used,
            'total' => $total,
            'left' => (int) $sub['left'],
            'endDate' => $sub['endDate'],
            'beginDate' => $sub['beginDate'],
        );
    }

    if ($mapDirty) {
        legion_moyklass_user_map_save($coachSlug, $rawMap);
    }

    return array(
        'ok' => true,
        'message' => 'Абонементы МойКласс: обновлено ' . $updated . ', пропущено ' . $skipped,
        'updated' => $updated,
        'skipped' => $skipped,
        'details' => $details,
    );
}
