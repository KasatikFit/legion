<?php
/**
 * Покупка косметики за монеты/алмазы (авторизованный игрок).
 */
require_once __DIR__ . '/_lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    legion_mb_fail(405, 'Метод не поддерживается');
}

/** Цены должны совпадать с src/shop.ts */
function legion_mb_shop_catalog() {
    return array(
        'frame-bronze' => array('kind' => 'frame', 'coins' => 50, 'gems' => 0),
        'frame-crimson' => array('kind' => 'frame', 'coins' => 150, 'gems' => 0),
        'frame-laurel' => array('kind' => 'frame', 'coins' => 220, 'gems' => 0),
        'frame-gold' => array('kind' => 'frame', 'coins' => 0, 'gems' => 5),
        'frame-eagle' => array('kind' => 'frame', 'coins' => 0, 'gems' => 12),
        'trail-sparks' => array('kind' => 'trail', 'coins' => 80, 'gems' => 0),
        'trail-sand' => array('kind' => 'trail', 'coins' => 110, 'gems' => 0),
        'trail-blood' => array('kind' => 'trail', 'coins' => 160, 'gems' => 0),
        'trail-iron' => array('kind' => 'trail', 'coins' => 190, 'gems' => 0),
        'hp-crimson' => array('kind' => 'hpBar', 'coins' => 60, 'gems' => 0),
        'hp-stone' => array('kind' => 'hpBar', 'coins' => 90, 'gems' => 0),
        'hp-gold' => array('kind' => 'hpBar', 'coins' => 0, 'gems' => 8),
        'arena-ember' => array('kind' => 'arenaBg', 'coins' => 120, 'gems' => 0),
        'arena-fog' => array('kind' => 'arenaBg', 'coins' => 200, 'gems' => 0),
        'arena-night' => array('kind' => 'arenaBg', 'coins' => 260, 'gems' => 0),
        'arena-marble' => array('kind' => 'arenaBg', 'coins' => 0, 'gems' => 9),
        'avatar-mark' => array('kind' => 'avatar', 'coins' => 40, 'gems' => 0),
        'avatar-lion' => array('kind' => 'avatar', 'coins' => 180, 'gems' => 0),
        'avatar-wolf' => array('kind' => 'avatar', 'coins' => 0, 'gems' => 3),
        'avatar-eagle' => array('kind' => 'avatar', 'coins' => 0, 'gems' => 7),
        'fx-victory-gold' => array('kind' => 'victoryFx', 'coins' => 0, 'gems' => 10),
        'fx-victory-crimson' => array('kind' => 'victoryFx', 'coins' => 0, 'gems' => 12),
        'nick-glow' => array('kind' => 'nickStyle', 'coins' => 100, 'gems' => 0),
        'nick-crimson' => array('kind' => 'nickStyle', 'coins' => 140, 'gems' => 0),
    );
}

$payload = legion_mb_read_json();
$token = isset($payload['token']) ? (string) $payload['token'] : '';
$itemId = isset($payload['itemId']) ? preg_replace('/[^a-z0-9_\-]/i', '', (string) $payload['itemId']) : '';

$pdo = legion_mb_pdo();
$session = legion_mb_require_player_session($pdo, $token);
$playerId = (int) $session['player_id'];

$catalog = legion_mb_shop_catalog();
if ($itemId === '' || !isset($catalog[$itemId])) {
    legion_mb_fail(400, 'Нет такого товара');
}
$item = $catalog[$itemId];

if (!legion_mb_has_col($pdo, 'coins') || !legion_mb_has_col($pdo, 'gems')) {
    legion_mb_fail(503, 'Экономика ещё не настроена на сервере');
}

$select = 'coins, gems';
if (legion_mb_has_col($pdo, 'coins_spent')) {
    $select .= ', coins_spent';
}
if (legion_mb_has_col($pdo, 'gems_spent')) {
    $select .= ', gems_spent';
}
if (legion_mb_has_col($pdo, 'cosmetics_json')) {
    $select .= ', cosmetics_json';
}

try {
    $pdo->beginTransaction();
    $stmt = $pdo->prepare("SELECT $select FROM legion_mb_players WHERE id = ? FOR UPDATE");
    $stmt->execute(array($playerId));
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        $pdo->rollBack();
        legion_mb_fail(404, 'Игрок не найден');
    }

    $coins = (int) $row['coins'];
    $gems = (int) $row['gems'];
    $coinsSpent = isset($row['coins_spent']) ? (int) $row['coins_spent'] : 0;
    $gemsSpent = isset($row['gems_spent']) ? (int) $row['gems_spent'] : 0;

    $cos = legion_mb_decode_json_field(isset($row['cosmetics_json']) ? $row['cosmetics_json'] : null);
    $owned = array();
    $equipped = array();
    if (is_array($cos)) {
        if (!empty($cos['owned']) && is_array($cos['owned'])) {
            foreach ($cos['owned'] as $id) {
                if (is_string($id) && $id !== '') {
                    $owned[$id] = true;
                }
            }
        }
        if (!empty($cos['equipped']) && is_array($cos['equipped'])) {
            $equipped = $cos['equipped'];
        }
    }

    if (isset($owned[$itemId])) {
        $pdo->rollBack();
        legion_mb_fail(409, 'Уже куплено');
    }

    $priceCoins = (int) $item['coins'];
    $priceGems = (int) $item['gems'];
    if ($priceGems > 0) {
        if ($gems < $priceGems) {
            $pdo->rollBack();
            legion_mb_fail(400, 'Не хватает алмазов');
        }
        $gems -= $priceGems;
        $gemsSpent += $priceGems;
    } else {
        if ($coins < $priceCoins) {
            $pdo->rollBack();
            legion_mb_fail(400, 'Не хватает монет');
        }
        $coins -= $priceCoins;
        $coinsSpent += $priceCoins;
    }

    $owned[$itemId] = true;
    $equipped[$item['kind']] = $itemId;
    $cosPayload = json_encode(array(
        'owned' => array_keys($owned),
        'equipped' => $equipped,
    ));

    $sets = array('coins = ?', 'gems = ?');
    $params = array($coins, $gems);
    if (legion_mb_has_col($pdo, 'coins_spent')) {
        $sets[] = 'coins_spent = ?';
        $params[] = $coinsSpent;
    }
    if (legion_mb_has_col($pdo, 'gems_spent')) {
        $sets[] = 'gems_spent = ?';
        $params[] = $gemsSpent;
    }
    if (legion_mb_has_col($pdo, 'cosmetics_json')) {
        $sets[] = 'cosmetics_json = ?';
        $params[] = $cosPayload;
    }
    $params[] = $playerId;

    $stmt = $pdo->prepare(
        'UPDATE legion_mb_players SET ' . implode(', ', $sets) . ' WHERE id = ?'
    );
    $stmt->execute($params);
    $pdo->commit();
} catch (Exception $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    legion_mb_fail(500, 'Покупка не удалась: ' . $e->getMessage());
}

$player = legion_mb_fetch_player($pdo, $playerId);
legion_mb_ok(array(
    'success' => true,
    'player' => $player,
));
