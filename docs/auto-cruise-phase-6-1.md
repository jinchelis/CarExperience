# Auto Cruise Phase 6.1

Phase 6 at `645e26f` had no route-driven indicator command. A signal selected with Q or R could keep flashing as Auto Cruise took a turn in the opposite direction. The lamp assignment uses the car's +X side for the driver's left and −X for the right.

Cruise routes now record each junction maneuver from the signed yaw between the incoming and outgoing world-space travel tangents. Reversed legs reverse their tangents before classification. Turns of at least 24° request an indicator. Continuing on the same road through an intersection, following a bend, and correcting the steering leave the cruise request clear.

The signal starts about 2.2 seconds ahead at the current speed, with an 8–20 m lookahead. The measured lead was 8.0–13.3 m. It stays on through the connector and cancels 5 m into the outgoing lane. In the physics tests the chassis had aligned with the outgoing lane by that point. Hazards take priority, followed by the manual indicator and then the cruise request. Disengagement clears the cruise request and preserves any active manual command. The front, rear, and mirror lamps share the existing 80 flashes/minute clock.

## Speed and road following

The old route planner limited the main road to 6.3 m/s (22.7 km/h) and East Bypass to 5.3 m/s (19.1 km/h) before applying curvature and braking limits. The throttle controller reduced demand as the car approached its target, so drag brought the actual peak down to 20.9 km/h.

The tuned controller budgets speed by road type, lane curvature, available width, and wheel support. It propagates junction, bridge, and bend limits backward along the path so braking can start on the approach. It uses a speed-dependent steering lookahead, a steering rate limit, and a damped throttle/brake command with a coasting interval. Obstacle lookahead grows with the square of speed and covers both the scan interval and brake response. Manual driving uses the existing steering and powertrain.

| Rapier measurement | Forward | Reverse |
| --- | ---: | ---: |
| Main-road peak | 27.0 km/h | 27.9 km/h |
| Main-road peak on low-curvature sections | 26.9 km/h | 27.4 km/h |
| East Bypass peak | 30.5 km/h | 31.1 km/h |
| Market Lane peak | 24.0 km/h | 24.0 km/h |
| Mean across all circuits | 17.9 km/h | 18.2 km/h |
| Junction and connector range | 9.9–16.0 km/h | 10.6–16.5 km/h |
| Raised bridge range | 16.4–19.1 km/h | 13.6–20.1 km/h |
| Tight-bend sample range | 9.6–18.8 km/h | 9.2–17.6 km/h |
| Maximum sampled lateral distance from the planned lane | 1.43 m | 1.09 m |
| Maximum deceleration during scenic circulation | 1.44 m/s² | 1.54 m/s² |

The low-curvature sample uses road-center curvature below 0.02 m⁻¹. The East Bypass peaks occur on shallow curves. Its flatter sampled sections reached 21.3 km/h forward and 19.7 km/h in reverse, where the junction approaches and available acceleration distance constrain speed.

Six circuits per direction covered all 24 planned maneuvers, with all four wheels on asphalt throughout. The normalized steering command changed by at most 0.067 per 60 Hz step and had zero measured sign reversals above 27 km/h beyond the 0.025 deadband. The obstacle run detected a barrier at 28.9 km/h and stopped in 18.6 m at a peak of 2.64 m/s² deceleration. The chassis center remained 9.38 m from the barrier center. The car held the stop, ignored a brief clearing, and resumed after sustained clearance.

| Junction | Forward itinerary | Reverse itinerary |
| --- | --- | --- |
| Canal East | Right | Left |
| South Gate | Right | Left |
| Market North | Left | Right |
| Market South | Left | Right |

Straight-through and ordinary-bend cases kept the cruise request clear. Chrome checked the physical front, rear, and mirror emitters on the Canal East right turn and the Market North left turn, including shared blink phases, hazard priority, camera switches, manual takeover, and Recover Car.

In the Chrome wide-camera sample, cruise navigation averaged 0.065 ms per physics step and obstacle queries averaged 0.113 ms per scan. Mean frame time was 19.2 ms with cruise off and 19.4 ms with cruise on. Both samples had a 24.3 ms 95th percentile frame time.

## Future environment requests

Keep manual headlight and wiper commands in `CarState`. A future environment controller can supply separate headlight and wiper requests there. Resolve those into the effective values that `ExteriorLights` and `WiperController` already consume, with an explicit player mode to select automation or force a setting. This keeps the keyboard and cockpit actions as player commands and leaves the renderers responsible for applying the resolved state.
