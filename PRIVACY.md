# CalDAV Calendar privacy

With both companion settings blank, the native BUSY Bar app uses a synthetic
schedule generated on the device. It makes no external requests in this mode.

In live mode, the Python companion on your computer fetches the CalDAV or ICS
sources you configure. The BUSY Bar polls the companion address you enter and
sends a dedicated token in the `X-Busy-Calendar-Token` header. The app receives
the current display state and the seconds until its countdown ends. With
`--show-titles`, the response can also include a shortened event title where
the calendar's display settings permit it. Calendar credentials, feed URLs,
full event records, attendee details and meeting links are kept on the computer.
The companion has no cloud relay or analytics.

The companion keeps calendar readings in memory. Its feed responses disable
caching and the server omits HTTP access logs. The bar stores the companion URL
and token in its app settings and keeps the current reading in memory. Remove
both app settings and relaunch to return to demo mode. Stop the companion to
close the listener, or restart it with a new token and update the app settings
to revoke the prior value.

The listener uses plain HTTP. Use a dedicated token on a trusted private
network and keep the port off the public internet. Event titles can appear
on the bar if enabled. Systems on the network that can observe the traffic
can read the token and display data.

The separately configured Python display service can use the BUSY Bar HTTP API
or BUSY Cloud according to its own connection settings.
