# session-scheduling Specification (delta)

## ADDED Requirements

### Requirement: Recurrence Template Editing

`PATCH /sessions/rules/:id` SHALL accept `startTime`, `coachId`, and `capacity`,
each optional, and MUST require `admin`. It MUST apply only to occurrences of
that rule whose `startAt` is later than the moment of the edit, and MUST NOT
modify past occurrences or occurrences of other rules.

Lowering `capacity` below the `bookedCount` of any affected occurrence MUST
return `409 CAPACITY_BELOW_BOOKED` and MUST leave every occurrence unchanged.

A change of `startTime` MUST cancel each affected occurrence that has booked
members, refund every consumed credit or pass, release the seats, expire the
waitlist, and notify each booked member, using the same cascade as
`DELETE /sessions/:id`. Occurrences with no booked members MAY be cancelled and
regenerated at the new time. After a `startTime` change the rule SHALL
materialize occurrences at the new time from the edit date onward.

A change of `coachId` MUST update the affected occurrences and MUST notify each
member booked on them. A change of `capacity` upward MUST update the affected
occurrences without notifying members.

#### Scenario: Future occurrences follow the template

- GIVEN a rule for Monday 09:15 with future occurrences and a past occurrence
- WHEN an admin sets `coachId` to coach B
- THEN every future occurrence SHALL have coach B
- AND the past occurrence SHALL be unchanged

#### Scenario: Capacity below booked is blocked as a whole

- GIVEN three future occurrences, one with `bookedCount: 4`
- WHEN an admin sets `capacity: 3`
- THEN the response SHALL be `409 CAPACITY_BELOW_BOOKED`
- AND none of the three occurrences SHALL change

#### Scenario: Time change refunds and notifies booked members

- GIVEN a future occurrence with two booked members who paid with credits
- WHEN an admin changes `startTime` from `09:15` to `10:00`
- THEN that occurrence SHALL be `cancelled`
- AND each booked member SHALL be refunded and notified
- AND occurrences at `10:00` SHALL exist from the edit date onward

#### Scenario: Member cannot edit a template

- GIVEN an authenticated `reception` or `coach`
- WHEN they call `PATCH /sessions/rules/:id`
- THEN the response SHALL be `403`
