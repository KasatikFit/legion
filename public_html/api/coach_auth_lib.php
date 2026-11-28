<?php

require_once __DIR__ . '/coaches.php';
require_once __DIR__ . '/coaches_lib.php';
require_once __DIR__ . '/coach_data_lib.php';

function legion_coach_auth_config_path() {
    return __DIR__ . '/coach_auth.php';
}

function legion_coach_auth_map() {
    static $map = null;
    if ($map !== null) {
        return $map;
    }
    $map = array();
    $path = legion_coach_auth_config_path();
    if (is_file($path)) {
        $loaded = require $path;
        if (is_array($loaded)) {
            $map = $loaded;
        }
    }
    return $map;
}

function legion_coach_auth_is_configured($coachSlug) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    if (legion_coach_auth_hash_from_db($coachSlug) !== '') {
        return true;
    }
    $map = legion_coach_auth_map();
    if (isset($map[$coachSlug]) && is_array($map[$coachSlug])) {
        $entry = $map[$coachSlug];
        if (!empty($entry['password_hash']) || !empty($entry['password'])) {
            return true;
        }
    }
    if ($coachSlug === 'pilot-demo' && is_file(__DIR__ . '/pilot_auth.php')) {
        return true;
    }
    return false;
}

function legion_coach_verify_password($coachSlug, $password) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    $hash = legion_coach_auth_hash_from_db($coachSlug);
    if ($hash !== '' && password_verify((string) $password, $hash)) {
        return true;
    }
    $map = legion_coach_auth_map();
    if (isset($map[$coachSlug]) && is_array($map[$coachSlug])) {
        $entry = $map[$coachSlug];
        if (!empty($entry['password_hash'])) {
            return password_verify((string) $password, (string) $entry['password_hash']);
        }
        if (isset($entry['password'])) {
            return hash_equals((string) $entry['password'], (string) $password);
        }
    }
    if ($coachSlug === 'pilot-demo' && function_exists('legion_pilot_verify_password')) {
        return legion_pilot_verify_password($password);
    }
    return false;
}

/** Календарный день авторизации (Самара) — пароль нужен раз в сутки. */
function legion_coach_auth_today() {
    try {
        $tz = new DateTimeZone('Europe/Samara');
    } catch (Exception $e) {
        $tz = new DateTimeZone('UTC');
    }
    $dt = new DateTime('now', $tz);
    return $dt->format('Y-m-d');
}

function legion_coach_session_start() {
    if (session_status() === PHP_SESSION_NONE) {
        // Планшет/WebView: держим cookie до конца дня (~20 ч), чтобы не вводить пароль снова
        $lifetime = 20 * 3600;
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443)
            || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
        if (function_exists('session_set_cookie_params')) {
            if (PHP_VERSION_ID >= 70300) {
                session_set_cookie_params(array(
                    'lifetime' => $lifetime,
                    'path' => '/',
                    'secure' => $secure,
                    'httponly' => true,
                    'samesite' => 'Lax',
                ));
            } else {
                // PHP 5.6 / Beget: явный httponly+secure, иначе cookie сессии иногда не уходит на POST
                session_set_cookie_params($lifetime, '/', '', $secure, true);
            }
        }
        @ini_set('session.gc_maxlifetime', (string) $lifetime);
        @ini_set('session.cookie_lifetime', (string) $lifetime);
        @ini_set('session.use_only_cookies', '1');
        @ini_set('session.cookie_httponly', '1');
        if ($secure) {
            @ini_set('session.cookie_secure', '1');
        }
        session_start();
    }
}

function legion_coach_auth_token_new() {
    if (function_exists('random_bytes')) {
        return bin2hex(random_bytes(24));
    }
    if (function_exists('openssl_random_pseudo_bytes')) {
        return bin2hex(openssl_random_pseudo_bytes(24));
    }
    return sha1(uniqid((string) mt_rand(), true) . microtime(true));
}

/** Файл bearer-токена (не зависит от PHP session cookie на Beget/PHP 5.6). */
function legion_coach_auth_token_path($coachSlug) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    $dir = __DIR__ . '/data/coach_tokens';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir . '/' . preg_replace('/[^a-z0-9\-]/', '', $coachSlug) . '.json';
}

function legion_coach_auth_token_store($coachSlug, $token) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    $token = trim((string) $token);
    if ($token === '') {
        return false;
    }
    $payload = array(
        'token' => $token,
        'day' => legion_coach_auth_today(),
        'exp' => time() + (20 * 3600),
        'at' => time(),
    );
    $path = legion_coach_auth_token_path($coachSlug);
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
    return $json !== false && @file_put_contents($path, $json, LOCK_EX) !== false;
}

function legion_coach_auth_token_clear($coachSlug) {
    $path = legion_coach_auth_token_path($coachSlug);
    if (is_file($path)) {
        @unlink($path);
    }
}

function legion_coach_auth_token_from_request() {
    // Только header/GET — php://input нельзя читать здесь (сломает JSON body у update_*)
    if (!empty($_SERVER['HTTP_X_LEGION_COACH_TOKEN'])) {
        return trim((string) $_SERVER['HTTP_X_LEGION_COACH_TOKEN']);
    }
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $auth = trim((string) $_SERVER['HTTP_AUTHORIZATION']);
        if (stripos($auth, 'Bearer ') === 0) {
            return trim(substr($auth, 7));
        }
    }
    if (!empty($_GET['authToken'])) {
        return trim((string) $_GET['authToken']);
    }
    return '';
}

function legion_coach_auth_token_valid($coachSlug, $token) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    $token = trim((string) $token);
    if ($token === '' || strlen($token) < 16) {
        return false;
    }
    $path = legion_coach_auth_token_path($coachSlug);
    if (!is_file($path)) {
        return false;
    }
    $raw = @file_get_contents($path);
    $data = $raw ? json_decode($raw, true) : null;
    if (!is_array($data) || empty($data['token'])) {
        return false;
    }
    if (!hash_equals((string) $data['token'], $token)) {
        return false;
    }
    $day = isset($data['day']) ? (string) $data['day'] : '';
    if ($day === '' || $day !== legion_coach_auth_today()) {
        return false;
    }
    $exp = isset($data['exp']) ? (int) $data['exp'] : 0;
    if ($exp > 0 && time() > $exp) {
        return false;
    }
    return true;
}

function legion_coach_is_authenticated($coachSlug) {
    $coachSlug = legion_coach_normalize_slug($coachSlug);

    // 1) Bearer-токен (основной путь для сайта на PHP 5.6 / нестабильных session cookie)
    $reqToken = legion_coach_auth_token_from_request();
    if ($reqToken !== '' && legion_coach_auth_token_valid($coachSlug, $reqToken)) {
        return true;
    }

    // 2) Классическая PHP-сессия (ТВ / старые клиенты)
    legion_coach_session_start();
    if (empty($_SESSION['legion_coach_auth']) || !is_array($_SESSION['legion_coach_auth'])) {
        return false;
    }
    if (empty($_SESSION['legion_coach_auth'][$coachSlug])) {
        return false;
    }
    $entry = $_SESSION['legion_coach_auth'][$coachSlug];
    // Старый формат: true
    if ($entry === true) {
        return true;
    }
    if (!is_array($entry)) {
        return false;
    }
    $day = isset($entry['day']) ? (string) $entry['day'] : '';
    if ($day === '' || $day !== legion_coach_auth_today()) {
        unset($_SESSION['legion_coach_auth'][$coachSlug]);
        return false;
    }
    return true;
}

/**
 * @return string|null выданный bearer-токен при $authenticated=true
 */
function legion_coach_set_authenticated($coachSlug, $authenticated) {
    legion_coach_session_start();
    $coachSlug = legion_coach_normalize_slug($coachSlug);
    if (!isset($_SESSION['legion_coach_auth']) || !is_array($_SESSION['legion_coach_auth'])) {
        $_SESSION['legion_coach_auth'] = array();
    }
    if ($authenticated) {
        if (function_exists('session_regenerate_id')) {
            @session_regenerate_id(true);
        }
        $_SESSION['legion_coach_auth'][$coachSlug] = array(
            'day' => legion_coach_auth_today(),
            'at' => time(),
        );
        $token = legion_coach_auth_token_new();
        legion_coach_auth_token_store($coachSlug, $token);
        return $token;
    }

    unset($_SESSION['legion_coach_auth'][$coachSlug]);
    legion_coach_auth_token_clear($coachSlug);
    return null;
}

function legion_coach_require_auth_json($coachSlug) {
    if (!legion_coach_is_authenticated($coachSlug)) {
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array('error' => 'Требуется вход'), JSON_UNESCAPED_UNICODE);
        exit;
    }
}
