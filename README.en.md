# BOJ Workbook Progress

[한국어](README.md) | **English**

A Chrome extension that brings back the **progress bars** on Baekjoon Online Judge (acmicpc.net) workbook lists.

The "진행도" (Progress) column on BOJ workbook lists now shows only an empty gray bar. This extension works out how many problems you have solved in each workbook and saves it in your browser. Workbook list pages then show bars like `6 / 25`, the way they used to look.

![Workbook list with progress bars](screenshots/list.png)

## Features

- **Progress bars on list pages**: Bars are drawn in the progress column from saved results, using BOJ's original Bootstrap 3 styling.
  - Completed workbooks (e.g. `50 / 50`) turn green.
  - Workbooks that haven't been loaded yet stay as an empty bar.
  - Hovering over a bar shows when it was last updated.
- **Automatic update on workbook pages**: Opening a workbook page (`/workbook/view/{id}`) calculates and saves its progress. As on the original site, no bar is shown on the workbook page itself.
- **↻ 전체 불러오기 (Load all)**: The button next to the progress column header loads every workbook shown on the current page.
  - Workbooks that have never been loaded go first, then the rest from oldest to newest.
  - It waits 1.2 seconds between requests to keep load on the server low.
  - Bar stripes stay still, and animate only on the row being loaded.
  - Each workbook is saved as soon as it finishes, so leaving the page partway through keeps everything loaded so far.
  - If a request fails, loading stops and the button shows `중단 (n/m)` (stopped). Hover over the button to see why.- **Supported pages**: Any workbook list that has a progress column, such as My workbooks, Popular, code.plus, Series and Public.

## Installation

Supports Chrome, Naver Whale and Firefox.

**Chrome Web Store**: [Install BOJ Workbook Progress](https://chromewebstore.google.com/detail/boj-workbook-progress/aoeinkfkpipanakgfaklcodcnnagnkol)

**Chrome**
1. Download this repository.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the repository folder.

**Naver Whale**
1. Open `whale://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked extension** and select the repository folder.

**Firefox** (140 or later)
1. Run `scripts/build.sh` to create `dist/boj-workbook-progress-firefox-v*.zip`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select the zip. Temporary add-ons are removed when Firefox restarts.

## Build

```sh
scripts/build.sh
```

Creates one release zip per browser in `dist/`.

| File | For |
|---|---|
| `boj-workbook-progress-chromium-v*.zip` | Chrome Web Store, Whale Store |
| `boj-workbook-progress-firefox-v*.zip` | Firefox Add-ons (AMO). Its manifest adds Firefox-specific settings (`browser_specific_settings`). |

## Usage

1. Log in to BOJ.
2. Click the extension icon, enter your **BOJ username** and save. If left blank, the extension tries to find your username at the top of the page, but entering it yourself is more reliable.
3. On a workbook list page (e.g. `/workbook/mine`), click **↻ 전체 불러오기**, or open workbook pages one at a time.
4. Go back to the list page to see the progress bars.

The popup also sets the **캐시 유지 기간** (cache duration): 7 days by default, adjustable from 1 to 365. Progress older than that is deleted automatically. **캐시 삭제** (Clear cache) deletes all saved progress; your username and settings are kept.
## How it works

- **Solved problems**: Read from the "맞은 문제" (Solved) list on your profile page (`/user/{username}`). The list is reused for 10 minutes before being fetched again.
- **Problems in a workbook**: Collected from the `/problem/{id}` links in the workbook page's problem table.
- **Storage**: Results are saved in `chrome.storage.local` under keys of the form `bwp:{username}:{workbookId}`. Each account is stored separately, so using several accounts won't mix them up.
- **Cache expiry**: Each time a BOJ page opens, progress older than the cache duration (7 days by default) is deleted. Those workbooks show an empty bar again.
- **No external servers**: All requests go from your browser to acmicpc.net only. No data is sent anywhere else.

## Limitations

- Progress reflects the last time each workbook was loaded. To pick up newly solved problems, reopen the workbook page or click **↻ 전체 불러오기**.
- Changes to BOJ's page layout may break the extension. Look for messages starting with `[bwp]` in the DevTools console to find the cause.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest (Manifest V3) |
| `content.js` | Progress calculation, storage, list page rendering, Load all |
| `styles.css` | Load all button, stripes while updating, minimum bar width |
| `popup.html`, `popup.js` | Username and cache duration settings, cache clearing |
| `icons/` | Extension icons (16, 32, 48, 128px) |
| `scripts/build.sh` | Builds release zips per browser |
| `screenshots/` | Screenshots for the README (not needed to run the extension) |
