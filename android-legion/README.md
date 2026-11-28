# Легион силы — Android (планшет + ТВ + тренер)

Один проект, три flavor:

| Flavor | applicationId | UI | Назначение |
|---|---|---|---|
| `tablet` | `rf.legionsily.tablet` | WebView → `/tv/?mode=tablet` | Киоск: выбор тренера + пароль → отметки/результаты |
| `coach` | `rf.legionsily.coach` | WebView → `/coach-app/` | Телефон тренера: занятие, результаты, занос в Google |
| `tv` | `rf.legionsily.tv` | **Нативное Compose** + `/api/board/state.php` | Табло зала без пароля |

## TV 3.1 (native)

- Отдельный пакет `rf.legionsily.tv` — **не** путать с планшетом
- Точка входа: `TvBoardActivity` (Leanback + обычный launcher)
- Старт: выбор тренера (Касаткин / Зубченко) → табло группы
- Poll JSON `BASE_URL/api/board/state.php?coach=…` (~2.5 с)
- Roster: страницы по 8, смена каждые 10 с; tint мест 1–3 / 4–10
- Celebration: эпичное окно ранга для бронзы, серебра и золота + `MediaPlayer` (`rank_bronze`)
- `minSdk 28`, `versionName 3.1.0` / `versionCode 40`
- WebView-табло на сайте (`/tv/`) остаётся fallback для браузера

Checkpoint WebView-киоска (2.1.0) сохранён в git до перехода на native.

## Установка TV APK на приставку

1. Удалите старое приложение, если ставили **планшетный** APK по ошибке.
2. Скопируйте `store/Legion-Sily-tv-debug.apk` или `store/Legion-Sily-tv-release.apk`.
3. Разрешите установку из неизвестных источников.
4. Установите **«Легион силы TV»**.
5. Запустите — выберите тренера, затем откроется табло.

## Сборка

```bat
cd android-legion
set JAVA_HOME=C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot
gradlew.bat :app:assembleTvDebug
gradlew.bat :app:assembleTvRelease
gradlew.bat :app:assembleTabletDebug
gradlew.bat :app:assembleCoachDebug
gradlew.bat :app:assembleCoachRelease
```

APK:
- `app/build/outputs/apk/tv/debug/Legion-Sily-tv-debug.apk`
- `app/build/outputs/apk/tv/release/Legion-Sily-tv-release.apk`
- `app/build/outputs/apk/tablet/debug/Legion-Sily-tablet-debug.apk`
- `app/build/outputs/apk/coach/debug/Legion-Sily-coach-debug.apk`
- `app/build/outputs/apk/coach/release/Legion-Sily-coach-release.apk`

Копии для раздачи: `store/`.

## Установка планшета

1. Задеплойте на сайт `/tv/`, `js/legion-tv.js`, `css/legion-tv.css`, `api/board_lib.php` (доступ Зубченко).
2. Скопируйте `store/Legion-Sily-tablet-debug.apk`.
3. Установите **«Легион силы»** (applicationId `rf.legionsily.tablet`).
4. При входе: выбрать тренера → ввести пароль → киоск отметок.

## Установка Coach APK на телефон

1. Задеплойте на сайт папку `/coach-app/` (и JS/CSS).
2. Скопируйте `store/Legion-Sily-coach-debug.apk` (или release).
3. Разрешите установку из неизвестных источников.
4. Установите **«Легион · Тренер»** и войдите паролем тренера.

## Android Studio

1. Откройте папку `android-legion`.
2. Build Variants → `tvDebug` / `tabletDebug` / `coachDebug`.
3. Build → Build APK(s).
