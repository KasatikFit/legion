<?php
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(array('error' => 'Метод не поддерживается'), JSON_UNESCAPED_UNICODE);
    exit;
}

$payload = json_decode(file_get_contents('php://input'), true);
if (!is_array($payload)) {
    $payload = $_POST;
}

$coach = isset($payload['coach']) ? (string) $payload['coach'] : '';
try {
    $coach = legion_coach_normalize_slug($coach);
} catch (InvalidArgumentException $e) {
    http_response_code(400);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
    exit;
}

legion_coach_require_auth_json($coach);

try {
    if (!function_exists('imagecreatetruecolor')) {
        throw new RuntimeException('На сервере нет GD — сжатие недоступно');
    }
    $stats = legion_pilot_recompress_existing_photos($coach);
    echo json_encode(array(
        'success' => true,
        'coach' => $coach,
        'processed' => $stats['processed'],
        'skipped' => $stats['skipped'],
        'failed' => $stats['failed'],
        'updated' => $stats['updated'],
        'details' => $stats['details'],
        'message' => 'Сжато: ' . (int) $stats['processed']
            . ', пропущено: ' . (int) $stats['skipped']
            . ', ошибок: ' . (int) $stats['failed'],
    ), JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
