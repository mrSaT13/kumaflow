<div align="center">

# 🎵 KumaFlow

**Современный десктоп-плеер для Navidrome / Subsonic с умной «Моей волной», Vibe Similarity, Library Sync и опциональным мозгом**

[🇷🇺 Русский](README.md) · [🇬🇧 English](README.en.md)

[![Release](https://img.shields.io/github/v/release/mrSaT13/kumaflow)](https://github.com/mrSaT13/kumaflow/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/mrSaT13/kumaflow/total)](https://github.com/mrSaT13/kumaflow/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)](https://github.com/mrSaT13/kumaflow/releases/latest)
[![License](https://img.shields.io/github/license/mrSaT13/kumaflow)](LICENSE.txt)
![Electron](https://img.shields.io/badge/Electron-40-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Version](https://img.shields.io/badge/version-1.14.8-blue)

</div>

> Глубоко переработанный форк [Aonsoku](https://github.com/victoralvesf/aonsoku) — с новой «Моей волной», переработанной Библиотекой, закреплёнными артистами, Remote Control, Library Sync и связкой с мозгом.

---

## 🧩 Экосистема KumaFlow

| Репозиторий | Что это | Ссылка |
|---|---|---|
| 🎵 **KumaFlow Player** | Этот репозиторий — десктоп-плеер (Windows · macOS · Linux) + web-режим. Локальный ML, Vibe Similarity, Smart Auto-DJ, книги, Remote Control | [github.com/mrSaT13/kumaflow](https://github.com/mrSaT13/kumaflow) |
| 🧠 **KumaFlow Brain** | Опциональный серверный мозг: sonic-анализ (librosa), CLAP-поиск по смыслу, «Моя волна» per-user, recall/ranker/warm за переключателями, daily-плейлисты, тексты, бэкапы | [github.com/mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain) |
| 📱 **KumaFlow Mobile** | Мобильный клиент на Flutter (Android · Windows · Linux): Subsonic/Navidrome, офлайн-кеш, «Моя волна», тексты, Chromecast/DLNA. Отдельный репозиторий и отдельные релизы | [github.com/mrSaT13/KumaFlow_mobile](https://github.com/mrSaT13/KumaFlow_mobile) |

**Как это работает вместе:**

```
Navidrome :4533 (музыка)
   ├─→ KumaFlow Player (этот репозиторий) — играет, показывает, управляет
   └─→ KumaFlow Brain :8000 (опционально) — анализирует, рекомендует, ведёт волну
            ↑ плеер шлёт события/лайки/подписки, забирает волну, daily-микс, новинки, handoff
```

Без мозга плеер полностью работает на локальном ML. С мозгом «Моя волна» становится умнее (CLAP + скип-риск + UCB-бандит), появляется общая очередь между устройствами, «KumaFlow Mix» и уведомления о новинках подписанных артистов.

---

## 🆕 Что нового

> Полный список — в [CHANGES.md](./CHANGES.md) и на [странице релизов](https://github.com/mrSaT13/kumaflow/releases).

- 🌊 **KumaWave V3** — живой WebGL-шейдер: палитра под обложку, дыхание в такт музыке, цикл форм, лучи от ударов; V1/V2 остались как спокойные варианты (1.13.0)
- 🔔 **Library Sync** — подписки на артистов уходят в мозг, «Новинки подписок» показываются тостом и карточкой на главной, а треки точечно докачиваются в офлайн-кеш (1.14.0)
- 🎛 **Remote Control** — автоматическое правило брандмауэра для exe и UAC-fallback, если нужны права администратора: пульт виден и в гостевой сети (1.14.1)
- 🧠 **Раздел «Мозг»** — статус подключения, диагностика последней волны (принятые пилюли, причина пересборки), миграция версии профиля (1.14.2–1.14.4)
- 🧪 **Волна и мозг** — пустые пилюли отправляются явно, запросы при `429` встают на паузу, волна в полёте одна, забаненный артист сразу вырезается из очереди (1.14.5–1.14.7)
- ⏭ **«Применить после текущего трека»** — новые пилюли вступают в силу после естественного окончания трека (1.14.8)

---

## ✨ Возможности

### 🌊 Моя волна и рекомендации

- **Два источника:** 🧠 Brain (если подключён и выбран) → локальный ML как фолбэк. Переключатель: Настройки → Мозг → режим `brain / local`
- **Пилюли (пресеты) волны:** занятие, характер, настроение, язык. Каталог и общие настройки подтягиваются с мозга (`/api/wave/options`, `/api/wave/settings`), ручной выбор всегда побеждает авто
- **«Применить после текущего трека»:** пилюли сохраняются сразу, но вступают в силу после естественного окончания текущего трека
- **Handoff между устройствами:** живая очередь + `position_sec` (подробно — в разделе [«Синхронизация между устройствами»](#-синхронизация-между-устройствами))
- **KumaWave V1 / V2 / V3:** статичная капля, SVG-эффекты по жанрам и живой WebGL-шейдер (плазма, цикл форм, лучи). Переключение: Настройки → Внешний вид
- **Vibe Similarity (локально):** анализ последних треков → средний «вайб» (BPM, energy, danceability, valence) → похожие + фильтр бана + плавные переходы
- **Smart Auto-DJ 2.0:** контекст времени суток, vibe-фильтрация, история без повторов, ban-лист
- **Дизлайки:** трек с дизлайком исключается из волны, а бан артиста действует во всех разделах — радио, рекомендациях, Auto-DJ и живой очереди
- **Сброс сида** гасит его и на сервере (`DELETE /api/wave/seed`), поэтому «В стиле: …» больше не залипает
- **Ответ 429:** общий предохранитель — `Retry-After` или экспоненциальная пауза, запросы волны сериализуются, лишние пересчёты не уходят на сервер

### 🔄 Синхронизация между устройствами

- Одна учётная запись — одна сессия: начни волну на ПК и продолжи на телефоне с той же секунды, и наоборот
- Каждое устройство публикует свой живой слот (`POST /api/wave/publish`): очередь, текущий трек, `position_sec`, паузу, `is_wave`, название ленты, пилюли и сид радио. Публикация идёт на play/pause/seek/смене трека, троттлинг — 5 секунд
- **«Продолжить с …»** в ховере карточки «Моя волна»: плеер опрашивает `/api/me/devices` раз в 30 секунд, скрывает свой слот и показывает, что играет на других устройствах
- При продолжении подтягиваются трек, позиция, хвост очереди, название ленты, `is_wave`, пилюли и сид — волна остаётся волной, а не превращается в «Мою коллекцию»
- Позиция короче 5 секунд не применяется; устаревшие слоты (TTL 10 минут) не предлагаются
- Имена устройств задаются в вебе мозга и видны в селекторе; без мозга синхронизации нет

### 📚 Библиотека и коллекция

- Исполнители / треки / альбомы, радиостанции, локальные файлы, «Для вас»
- Мне нравится, любимые исполнители/альбомы, плейлисты с переходом «Все плейлисты»
- Страница артиста: био (Wikipedia / MusicBrainz), дискография, похожие, радио по артисту
- **Подписки на артистов** и **«Новинки подписок»** — карточка на главной и отдельная лента; при работе с мозгом новинки группируются по альбомам
- Ban-лист: артист не играет нигде — радио, рекомендации, Auto-DJ, живая очередь

### 🔔 Library Sync (с мозгом)

- Подписки и отписки синхронизируются с мозгом (`POST/DELETE /api/library-sync/subscriptions`)
- Мозг присылает события о новинках (`kind=discovery`, точные Navidrome-id в `meta.tracks`), плеер показывает тост с количеством треков
- Проверка новинок: первый проход через минуту после старта, дальше раз в 15 минут; просмотренные записи не дублируются
- Новинки можно точечно докачать в офлайн-кеш — по точным id, без угадывания по названиям

### 📖 Аудиокниги (Audiobookshelf)

- Библиотека книг: фильтры «Все / Читаю / Прочитано», прогресс на карточке
- Страница книги: главы с длительностью, «Продолжить» с процентом, «С последней главы»
- Прогресс автосохраняется каждые 30 сек. Книги исключены из ML-рекомендаций

### 🎛 Remote Control

- Страница управления для телефона/браузера: большая обложка, очередь-шторка, PWA
- PIN-код 4–12 цифр (Настройки → Remote Control), WebSocket тоже за PIN'ом
- Выбор IP из всех интерфейсов (включая VPN/Tailscale), ручной ввод, запоминание
- **Автоправило брандмауэра** для exe плеера: пульт виден в гостевых и рабочих сетях, а не только дома. Если Windows требует права администратора — UAC-fallback с понятным диалогом
- QR/ссылка не пропадают после перезапуска

### 🎨 Внешний вид

- **50 тем** (светлые, тёмные, цветные), быстрые переключатели светлая/тёмная, стеклянные панели с настройкой размытия и прозрачности
- Кастомизация прогресс-бара, адаптив под 4K / ultrawide / ноутбуки
- Настраиваемая главная (drag-and-drop секций), настраиваемый сайдбар
- Discord RPC, горячие клавиши плеера и медиа-клавиши через MediaSession, экспорт/импорт настроек в JSON

### 🌐 Интеграции

- **Navidrome / Subsonic / OpenSubsonic** — основной источник музыки
- **KumaFlow Brain** — опционально (см. ниже)
- **Last.fm** — скробблинг, чарты, похожие, импорт любимого
- **ListenBrainz** — прослушивания
- **Fanart.tv / Apple Music / Discogs / Wikipedia** — фото, баннеры, био

---

## 🧠 Подключение мозга (опционально)

Мозг: **[github.com/mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain)** — Docker-стек (`backend :8000`, `web :3000`, Postgres, Redis, workers). Плееру нужен только `backend :8000` + токен.

1. Подними мозг по его README (5 минут: `docker compose pull && docker compose up -d`)
2. В плеере: Настройки → **Мозг** → вкл → `Base URL` (например `http://192.168.1.10:8000`) → `Token` (= `BRAIN_API_TOKEN` с сервера) → Сохранить
3. `user_id` поднимется сам при старте (не надо жать «Синхронизировать») — проверь статус «подключено» в тех же настройках
4. Источник волны: `brain` (по умолчанию) или `local` для сравнения

Что даёт:

- умная волна (`POST /api/wave/continue`), общие пилюли и настройки волны, живая очередь;
- автосинк вкусов: лайки и события уходят фоном раз в ~минуту, первый прогон ~20 секунд;
- «KumaFlow Mix» из daily-плейлиста мозга, сиды из трека или артиста;
- подписки и «Новинки подписок» (Library Sync);
- handoff: пауза здесь → «Продолжить с …» на другом устройстве;
- **диагностика последней волны** в разделе «Мозг»: какие пилюли сервер принял, какие ключи изменились и почему очередь пересобрана.

Тяжёлые функции мозга (**recall**, **ranker**, **warm batches**) включаются только в его веб-интерфейсе и по умолчанию выключены. Клиенту обновляться не нужно: при включении он просто получает более точную волну. Пока переключатели выключены, волна работает как раньше.

Без мозга всё выше не активно — плеер работает на локальном ML.

---

## 🚀 Установка

Скачай под свою ОС со страницы [**Releases (latest)**](https://github.com/mrSaT13/kumaflow/releases/latest). Проверка обновлений: Настройки → О программе → «Проверить обновления».

Релизы для Windows собираются в GitHub Actions по тегу `v*` (x64 и arm64), версия в теге должна совпадать с `package.json`.

### Windows (x64 / arm64)

`KumaFlow-v1.14.8-win-x64.exe` (NSIS) — установщик с выбором папки, ярлыком на рабочем столе и автообновлением.

### macOS (x64 / arm64)

`.dmg` → перетащи в Applications.

### Linux

```bash
# Debian/Ubuntu — имя файла по шаблону версии:
sudo dpkg -i KumaFlow-v1.14.8-linux-x64.deb

# AppImage
chmod +x KumaFlow-v1.14.8-linux-x64.AppImage
./KumaFlow-v1.14.8-linux-x64.AppImage
```

> ⚠️ Не копируй команды со старой версией — смотри точное имя файла в Releases.

### Web-режим (Docker, без Electron)

```bash
docker compose up -d
# открой http://localhost:8080
```

> `docker-compose.yml` в корне — это web-сборка (образ `kumaflow:latest`), не десктоп. Десктоп — только через exe/dmg/deb/AppImage из Releases.

---

## 🎯 Быстрый старт

```
1. Сервер: URL http://твой-сервер:4533 + логин/пароль Navidrome
2. (Опционально) Мозг: Настройки → Мозг → URL + Token
3. Лайкни 5–10 треков → «Моя волна» на главной → Play
4. Похожие на трек: ••• на треке → Vibe Similarity / Радио
5. Новинки: подпишись на артиста (колокольчик) → «Новинки подписок» на главной
```

---

## 📸 Скриншоты

| Главная — Моя волна | Библиотека | Для вас |
|---|---|---|
| <img width="1217" alt="Главная — Моя волна" src="https://github.com/user-attachments/assets/b3fa6107-3360-434c-93c5-5c7be5bca7d8" /> | <img width="1197" alt="Библиотека" src="https://github.com/user-attachments/assets/e7f6c548-87d9-4995-a715-f536af0c731a" /> | <img width="1204" alt="Для вас" src="https://github.com/user-attachments/assets/a0e1720b-f261-4df1-bf09-57d837caa06f" /> |

<details>
<summary><b>📚 Ещё: книги и Remote</b></summary>
<br/>

![Книги](media/audiobooks.png)

</details>

---

## 🛠️ Разработка

**Требования:** Node.js 20.19+ (CI собирает на Node 20) · pnpm 10+ · для Windows-сборки — Visual Studio 2022 с рабочей нагрузкой C++ (node-gyp). Electron 40 ставится зависимостью, отдельно устанавливать не нужно.

```bash
git clone https://github.com/mrSaT13/kumaflow.git
cd kumaflow
pnpm install
pnpm run electron:dev
```

Проверки:

```bash
pnpm run typecheck
pnpm run lint
pnpm run test        # Cypress, компонентные тесты
```

Сборка:

```bash
pnpm run build:win    # Windows (x64 + arm64 по electron-builder.yml)
pnpm run build:mac    # macOS
pnpm run build:linux  # Linux (AppImage / deb / tar.gz)
```

Структура (коротко): `src/` — рендер (React), `electron/` — main/preload, `resources/` — иконки и extra, `media/` — скриншоты для README, `out/` — сборка (не коммитить).

CI: `.github/workflows/desktop-release.yml` собирает Windows-установщики по тегу `v*` и публикует их в Releases вместе с `latest.yml`.

Вклад приветствуется: Fork → ветка `feature/...` → commit → Push → Pull Request.

---

## 📊 Проект

![Stars](https://img.shields.io/github/stars/mrSaT13/kumaflow?style=social)
![Forks](https://img.shields.io/github/forks/mrSaT13/kumaflow?style=social)

- **Changelog:** [CHANGES.md](./CHANGES.md)
- **Issues:** [GitHub Issues](https://github.com/mrSaT13/kumaflow/issues)
- **Мозг:** [mrSaT13/kumaflow-brain](https://github.com/mrSaT13/kumaflow-brain)
- **Мобильный клиент:** [mrSaT13/KumaFlow_mobile](https://github.com/mrSaT13/KumaFlow_mobile)

---

## 📄 Лицензия

Apache-2.0 — см. [LICENSE.txt](LICENSE.txt).

## 🙏 Благодарности

- [Aonsoku](https://github.com/victoralvesf/aonsoku) — база, с которой всё началось
- [Navidrome](https://www.navidrome.org/) — музыкальный сервер
- [Subsonic](http://www.subsonic.org/) / OpenSubsonic — API-стандарт
- [Audiobookshelf](https://audiobookshelf.org/) — аудиокниги
