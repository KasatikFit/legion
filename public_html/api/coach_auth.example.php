<?php
/**
 * Резервные пароли режима тренировки (если не заданы в MySQL legion_coach_auth).
 * Скопируйте в coach_auth.php на сервере (не в Git).
 *
 * Новых тренеров удобнее добавлять через /admin/ — пароль сразу попадёт в MySQL.
 * Приоритет: legion_coach_auth (БД) → этот файл.
 */
return array(
    'yakutin' => array(
        'password' => 'yakutin',
    ),
    'nikonov' => array(
        'password' => 'nikonov',
    ),
    'kasatkin' => array(
        'password' => 'kasatkin',
    ),
    'parkhaev' => array(
        'password' => 'parkhaev',
    ),
    'makarenkov' => array(
        'password' => 'makarenkov',
    ),
    'kostin' => array(
        'password' => 'kostin',
    ),
    'prigozhin-aleksandr' => array(
        'password' => 'prigozhin',
    ),
    'tarasenko-georgiy' => array(
        'password' => 'tarasenko',
    ),
    'yudin-dmitriy' => array(
        'password' => 'yudin',
    ),
    'cherkasov-aleksandr' => array(
        'password' => 'cherkasov',
    ),
    'zubchenko-aleksandr' => array(
        'password' => 'zubchenko',
    ),
    'kostikov' => array(
        'password' => 'kostikov',
    ),
    'bezrukov' => array(
        'password' => 'bezrukov',
    ),
    'nikiforov-yaroslav' => array(
        'password' => 'nikiforov',
    ),
    'pilot-demo' => array(
        'password' => 'pilot',
    ),
);
