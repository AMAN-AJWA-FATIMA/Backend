# Flutter layout and animation approach

## Layout
- One codebase. Choose layout from the window size, not the device type.
- At 850 logical pixels and wider the workspace shows a fixed sidebar. Below that it uses an app bar and drawer (`lib/main.dart`, `Workspace`).
- Use `MediaQuery.sizeOf` for app-level decisions and `LayoutBuilder` when a widget depends on the space its parent gives it.
- Keep orientation unlocked. Limit line length on wide screens rather than stretching text and fields.
- Urdu messages and input are wrapped in right-to-left `Directionality`.

## Animation
- Prefer implicit animations (`AnimatedContainer`) for simple state changes. Add an `AnimationController` only when timing must be controlled directly.
- Mouth shapes follow the server's viseme timestamps, with a 55 ms transition.

## Hosting the web build
The API only accepts cross-origin requests from `localhost` and `127.0.0.1` (`app/main.py`). Serve a production web build from the same origin as the API, or add its origin to the CORS settings.

## Still to check
- Each screen at phone, tablet and desktop widths.
- Keyboard navigation and large text sizes.
- Reduced motion: the app does not yet read `MediaQuery.disableAnimationsOf`.

## Reference
- https://docs.flutter.dev/ui/adaptive-responsive/best-practices
