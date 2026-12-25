# CalDAV Calendar for BUSY Bar

![Native display with sample data](screenshots/front-1@8x.png)


Opening the app with empty settings shows a labeled synthetic calendar
countdown. Press **Back** to exit. For live mode, see
[connect your calendar](../README.md#connect-your-calendar) and
[privacy](../PRIVACY.md).

## Build and install

Use Node 24 (see [.nvmrc](.nvmrc)). The native app requires BUSY Bar
HTTP API 27.12.0 or later.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run app:install
npm run app:run
```

The build outputs `dist/io.github.kurok.calendar.tgz`. The install and launch
commands use the bar's USB address by default. For Wi-Fi, enable the device's
Wi-Fi HTTP API and append `-- --addr <bar-address>` to each deploy command.
If the Wi-Fi HTTP API is password-protected, add `--password <password>`
after the same `--`. This device password is separate from the companion
token that the app sends to your computer.
