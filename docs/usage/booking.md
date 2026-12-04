# Booking pages

Share a link so people can book a free time on your calendar. Guests need no account.

## Create a booking event

1. Open **Calendar → Bookings**.
2. Select **New event**. You can also start from a 15 or 30 minute template.
3. Set the **Meeting name**, **Link slug**, **Duration** and **Location**.
4. Choose **Available days** and **Times**.
5. Select **Create**, then **Turn on**.
6. Select **Copy link** and share it.

## What guests see

1. They pick a date and time.
2. They enter name and email, and optional guests and notes.
3. They select **Schedule Event**.

The meeting appears on your calendar. The guest who booked gets a confirmation email with a calendar file.

## Availability rules

Only free times are offered: a booked time disappears for the next guest, and two guests cannot take the same time.
Every rule below is optional: an event with none of them behaves as before.

### Weekly hours

The days and time windows in the event editor repeat every week. Times use the time zone shown in the event.

### Time off and recurring blocks

**Unavailable times** creates a block for you as a host. A block applies to every booking event you host, so you only
enter vacation or lunch once. A block can be:

- a single date or an inclusive date range (a multi-day vacation), all day or between two hours;
- a weekly repeat on chosen weekdays, for example every Friday 12:00–14:00. Leave the end date empty to repeat until
  further notice.

A block is read in its own time zone, so a block entered in one zone still removes the right slots from an event in
another zone. Blocks from any host on the event remove the slot.

### Date overrides

A date override replaces the event's weekly hours on one date. Use it to open a Saturday or change the hours on a
single day. An empty override closes that date. Overrides are saved with the event, and the **Availability calendar**
shows the whole year with working days, time off, overrides and fully booked days; click a day or shift-click a range
to mark it as not working or set its hours. **Clear time off** frees only the selected dates: a longer vacation is
shortened, not deleted, and weekly blocks such as lunch stay as they are (manage them in **Unavailable times**).

### Only these dates

Set **Availability mode** to **Only dates I open** to ignore the weekly days completely. In this mode only dates with
a date override are bookable, which is useful when you open just a few specific Saturdays.

### Buffers, notice and limits

| Rule | What it does | Default |
| --- | --- | --- |
| Buffer before / after | Keeps that many minutes free around existing calendar events | 0 |
| Minimum notice | The earliest bookable time is this many minutes from now | 60 |
| Book ahead | How many days ahead the public picker looks | 14 |
| Max per day | At most this many bookings of this event for each host on a local day; empty means unlimited | Unlimited |

Max per day recognises the calendar events the booking created, including bookings made before this setting existed.

## Customize

| To | Do this |
| --- | --- |
| Change the email | Edit **Confirmation email**; empty fields use the default |
| Add co-hosts (Team license, admins) | **Add a host**; times must suit everyone. Up to 20 hosts. |
| Pause bookings | **Turn off** |
| Change your username in the link | Ask an admin |

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "This meeting is unavailable" | Turn the event on |
| No times offered | Check days, times and your calendar |

## Related

- [Calendar](calendar.md)
