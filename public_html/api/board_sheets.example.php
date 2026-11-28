<?php
/**
 * Занос посещаемости борта в Google Sheets («Ведомость Юных Пионеров»).
 * Скопируйте в board_sheets.php на сервере (не в Git).
 *
 * Таблица:
 *   https://docs.google.com/spreadsheets/d/13QVMOuRS0FZpVNHKxGtjtpT5T7gLPaK4g4qJuiKp7uM/edit?gid=795831488
 *   spreadsheetId: 13QVMOuRS0FZpVNHKxGtjtpT5T7gLPaK4g4qJuiKp7uM
 *   лист: «С февраля 25 года»
 *
 * Установка webhook:
 * 1. Освободите место на Google Диске (иначе запись/деплой могут падать).
 * 2. В таблице: Расширения → Apps Script.
 * 3. Вставьте код из api/board_sheets_appscript.gs.example, задайте SECRET.
 * 4. Деплой → Веб-приложение (выполнять от меня, доступ: Все / Anyone).
 * 5. URL веб-приложения → webhookUrl ниже; тот же SECRET → secret.
 *
 * PHP шлёт JSON: { secret, action: preview|export|snapshot|subs_status|day_marks, date, athletes, families, marks, limitDays }.
 * action=snapshot — чтение ведомости; day_marks — отметки за одну дату (админ → МойКласс).
 */
return array(
    'webhookUrl' => '', // https://script.google.com/macros/s/XXXX/exec
    'secret' => '',     // тот же секрет, что SECRET в Apps Script
    // Документация (не используются PHP — ID живёт в Apps Script):
    'spreadsheetId' => '13QVMOuRS0FZpVNHKxGtjtpT5T7gLPaK4g4qJuiKp7uM',
    'sheetName' => 'С февраля 25 года',
);
