# Unplug: work day counter

Your holidays as a patch panel. **Cable in: you work. Cable out: you are off.**

A small self-hosted PWA that keeps two counts at once, calendar days and working days, so you never have to do that maths again.

| Month | Pulling a cable | Year |
|---|---|---|
| ![Month view](public/screenshots/month.png) | ![Unplugging a day](public/screenshots/unplug.png) | ![Year view](public/screenshots/year.png) |

| Choose how days are counted | Add holidays by hand, or [import them](#add-your-holidays) | Sync the Android app with your server, if you want |
|---|---|---|
| ![Counting settings: full weeks, only what I pull or strict](public/screenshots/counting.png) | ![Adding a public holiday with its name, date and scope](public/screenshots/by-hand.png) | ![Server settings: address, password and Cloudflare Access keys](public/screenshots/server.png) |

| Dark | OLED | OLED, the year |
|---|---|---|
| ![Month view in the dark look](public/screenshots/dark.png) | ![Month view in the OLED look, on pure black](public/screenshots/oled.png) | ![Year view in the OLED look](public/screenshots/oled-year.png) |

Widgets for the Android home screen:

<img src="public/screenshots/widgets.png" width="600" alt="Three widgets: days left, this week's ports and today's port">

- Swipe to change month. Tap a cable to take the day off, then slide over others to pull several.
- See what it costs, what is left and how many days in a row you get before saving.
- Every cable ends in the WORK unit, whose LED bar shows the share of days you work, in the year or the month. Flip its switch to count weekends too.
- Work a weekend or a public holiday? Plug it in: it counts as worked and never touches your allowance.
- Tap the label of a public holiday to see its name.
- Light, dark and OLED black. Automatic follows the device.
- English and Spanish. Works offline: changes wait on the device and reach the server when it is back.
- An [Android app](#android-app) that needs no server at all, or syncs with yours.
- No dependencies, no build step, no tracking. One container, one JSON file.

## Run it

```sh
cp .env.example .env    # set APP_PASSWORD
docker compose up -d --build
```

Open `http://<host>:8085`. Without Docker: `APP_PASSWORD=something-long npm start` (Node 18 or newer).

Phones only install PWAs over HTTPS, so put it behind a reverse proxy or a tunnel to add it to the home screen. The proxy must send `X-Forwarded-Proto: https`, which makes the session cookie `Secure`.

### Cloudflare Tunnel and Access

1. Create a tunnel, point its public hostname to `http://unplug:3000` and put the token in `.env` as `TUNNEL_TOKEN`.
2. **Before** starting it, create an Access application for that hostname.
3. `docker compose --profile tunnel up -d`

The built-in login stays on in both cases, because the port is still open on your LAN.

## Android app

The app carries the whole interface inside. On its own it keeps everything on the phone and asks for nothing. Days, calendars and settings are part of Android's own backup, if you have it on; the server's password and keys are not. If you run a server, connect it in **Settings → Server** to see the same data everywhere. Three home screen widgets show the days left, this week's ports or just today's. The password and keys are encrypted with the phone's keystore. Plain `http` is only accepted for private addresses.

Behind Cloudflare Access, the app gets in with a service token:

1. In Zero Trust, create a **service token** and copy its Client ID and Client Secret.
2. In the Access application of your Unplug hostname, add a policy with the action **Service Auth** that includes that token. Keep the policy you use in the browser.
3. Paste both values in the app, together with your Unplug password.

**Settings → Server** on the web lists the phones that sync and when they last did. Removing one stops its app at once. If the phone was lost, also delete its token and change `APP_PASSWORD`: both are stored on it.

Download the APK from [Releases](https://github.com/Antonio36996/unplug-work-day-counter/releases/latest), for Android 8 or later, or build it with `gradle assembleRelease` in `android/`. On ARM machines, where Google ships no build tools, `android/build.sh` does it with the Debian ones.

## Add your holidays

**By hand:** in **Settings → Public holidays**, open **Add one by hand** and give its name, date and scope. The × next to a holiday removes it.

**All at once:** go to **Settings → Import the holidays**. Write your town, copy the request, give it to any AI assistant with web search and paste its answer back. You see the list before anything is saved. Check it: assistants do get dates wrong.

You can also write the file yourself. See [`examples/`](examples).

```json
{
  "format": "unplug-calendar",
  "year": 2027,
  "name": "Example Town",
  "allowance": { "natural": 30, "working": 22 },
  "holidays": [{ "date": "2027-01-01", "name": "New Year's Day", "scope": "national" }]
}
```

| Field | |
|---|---|
| `year` | Required. Every date must belong to it. |
| `holidays[].date` | Required, `YYYY-MM-DD`. |
| `holidays[].scope` | `national`, `regional`, `local` or `company`. |
| `allowance` | Optional. Days for that year only. |

CSV works too, with the columns `date,name,scope`. Importing replaces the holidays of that year.

## How days are counted

Working days are the cables you pull. Calendar days depend on the mode you choose in Settings:

| You take off | Full weeks (default) | Strict | Only what I pull |
|---|---|---|---|
| One Friday | 1 | 3 | 1 |
| Monday to Friday | 7 | 7 | 5 |
| Friday and the next Monday | 4 | 4 | 2 |

If your company counted a period differently, tap its label under the rack and write their numbers.

This is a calculator, not legal advice: your contract or collective agreement has the last word.

## Your data

Everything lives in the `data` volume: `state.json` and the key that signs sessions. Settings has a one-file backup and restore. To sign out every device, change `APP_PASSWORD` and restart.

## Development

```sh
APP_PASSWORD=development npm start
npm test
```

`public/js/core.js` holds the counting rules, the changes and their validation, shared by browser and server. `public/js/sync.js` is the offline queue behind `POST /api/sync`. `public/js/rack.js` draws the panels, and `public/js/theme.js` picks one of the sets of colours in `public/styles.css`. `android/` is a WebView around `public/` plus the requests, and the widgets, in five Java classes without dependencies.

## License

Unplug, by [Antonio36996](https://github.com/Antonio36996). You may use it, change it and share it, also commercially, if you keep the credit and share your changes under the same terms.

- **Code:** [AGPL-3.0](LICENSE), with the attribution terms in [NOTICE.md](NOTICE.md).
- **Visual design** (icons, screenshots, pictures): [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt).
- **Name and logo:** not licensed for other products.
- **B612 typeface:** [SIL Open Font License](public/fonts/OFL.txt).
