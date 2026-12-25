//! When a copy has to start on its own.

use jiff::civil::Date;
use jiff::{Timestamp, ZonedDateTime};

use crate::store::{Every, Plan};

/// Days that are looked at: a whole week and the current day again.
const DAYS: usize = 8;

/// The time of the plan in one day, if it has to start that day.
fn on(plan: &Plan, date: Date, now: &ZonedDateTime) -> Option<Timestamp> {
    let is_the_day = match plan.every {
        Every::Day => true,
        Every::Week => date.weekday().to_monday_one_offset() == plan.weekday,
        Every::Never => false,
    };
    let time = jiff::civil::time((plan.minute / 60).clamp(0, 23) as i8, (plan.minute % 60).clamp(0, 59) as i8, 0, 0);
    // If the clocks change just then, jiff takes the closest time that exists.
    is_the_day.then(|| Some(date.to_datetime(time).to_zoned_datetime(now.time_zone().clone()).ok()?.timestamp()))?
}

/// The last time that it had to start.
pub fn last(plan: &Plan, now: &ZonedDateTime) -> Option<i64> {
    let days = std::iter::successors(Some(now.date()), |date| date.yesterday().ok()).take(DAYS);
    let times = days.filter_map(|date| on(plan, date, now));
    times.map(Timestamp::as_second).find(|&time| time <= now.timestamp().as_second())
}

pub fn next(plan: &Plan, now: &ZonedDateTime) -> Option<i64> {
    let days = std::iter::successors(Some(now.date()), |date| date.tomorrow().ok()).take(DAYS);
    let times = days.filter_map(|date| on(plan, date, now));
    times.map(Timestamp::as_second).find(|&time| time > now.timestamp().as_second())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> ZonedDateTime {
        text.parse().unwrap()
    }

    #[test]
    fn knows_when_it_had_to_start() {
        let daily = Plan {
            site: 1,
            server: String::new(),
            remote: "/".into(),
            folder: String::new(),
            every: Every::Day,
            weekday: 1,
            minute: 3 * 60 + 30,
        };
        let second = |text| at(text).timestamp().as_second();
        // A Friday.
        let now = at("2026-12-25T03:29:59-05:00[America/Bogota]");
        assert_eq!(last(&daily, &now), Some(second("2026-12-24T03:30:00-05:00[America/Bogota]")));
        assert_eq!(next(&daily, &now), Some(second("2026-12-25T03:30:00-05:00[America/Bogota]")));
        let now = at("2026-12-25T03:30:00-05:00[America/Bogota]");
        assert_eq!(last(&daily, &now), Some(now.timestamp().as_second()));
        assert_eq!(next(&daily, &now), Some(second("2026-12-26T03:30:00-05:00[America/Bogota]")));

        let mondays = Plan { every: Every::Week, ..daily.clone() };
        assert_eq!(last(&mondays, &now), Some(second("2026-12-21T03:30:00-05:00[America/Bogota]")));
        assert_eq!(next(&mondays, &now), Some(second("2026-12-28T03:30:00-05:00[America/Bogota]")));
        let fridays = Plan { weekday: 5, ..mondays };
        assert_eq!(next(&fridays, &now), Some(second("2027-01-01T03:30:00-05:00[America/Bogota]")));

        let by_hand = Plan { every: Every::Never, ..daily.clone() };
        assert_eq!((last(&by_hand, &now), next(&by_hand, &now)), (None, None));

        // The clocks jump from 2:00 to 3:00: half past two does not exist that day.
        let early = Plan { minute: 2 * 60 + 30, ..daily };
        let spring = at("2026-03-08T01:00:00-05:00[America/New_York]");
        assert_eq!(next(&early, &spring), Some(second("2026-03-08T03:30:00-04:00[America/New_York]")));
    }
}
