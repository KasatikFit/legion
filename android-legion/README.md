# Легион силы — Android (планшет + ТВ)

Один проект, два flavor:

| Flavor | applicationId | URL | Назначение |
|---|---|---|---|
| `tablet` | `rf.legionsily.tablet` | `/tv/?mode=tablet` | Киоск отметок (нужен пароль тренера) |
| `tv` | `rf.legionsily.tv` | `/tv/?mode=tv&engine=auto` | Табло зала **без пароля** |

Большинство UI — на сайте. APK — WebView-оболочка (fullscreen, автозапуск).

## TV 2.0 (modern)

- Отдельный пакет `rf.legionsily.tv` — **не** путать с планшетом `rf.legionsily.tablet`
- В лаунчере приставки: **«Легион силы TV»**
- `engine=auto`: если WebView умеет современный JS — `legion-tv.js`, иначе `.compat.js`
- `minSdk 28` (Android 9+); на китайских боксах WebView часто старый — поэтому auto важен
- Принудительно: `?engine=modern` или `?engine=compat`

После правок `legion-tv.js` compat можно пересобрать (только для старых приставок):

```bat
cd public_html\js
npx --yes esbuild legion-tv.js --target=chrome70 --outfile=legion-tv.compat.js
```

## Установка TV APK на приставку

1. Удалите старое приложение, если ставили **планшетный** APK по ошибке.
2. Скопируйте `store/Legion-Sily-tv-debug.apk` на приставку (USB / скачать в браузере).
3. Разрешите установку из неизвестных источников.
4. Установите **«Легион силы TV»** (не «Легион силы»).
5. Запустите — сразу откроется табло (группа Касаткина).

## Сборка

```bat
cd android-legion
set JAVA_HOME=C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot
gradlew.bat :app:assembleTvDebug
gradlew.bat :app:assembleTabletDebug
```

APK:
- `app/build/outputs/apk/tv/debug/Legion-Sily-tv-debug.apk`
- `app/build/outputs/apk/tablet/debug/Legion-Sily-tablet-debug.apk`

Копии для раздачи: `store/`.

## Android Studio

1. Откройте папку `android-legion`.
2. Build Variants → `tvDebug` или `tabletDebug`.
3. Build → Build APK(s).
