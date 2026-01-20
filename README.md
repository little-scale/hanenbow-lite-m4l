# Hanenbow-lite

A browser-based clone of Hanenbow Level 1 from Electroplankton (Nintendo DS), designed to run inside Max 9's jweb object. Fish projectiles bounce off adjustable leaves, sending events to Max for audio triggering.

## Quick Start

1. In Max, create a `jweb` object
2. Send the message `readfile index.html` (with the full path to the file)
3. Fish will launch from the green leaf on the left
4. Drag leaves to adjust their angles
5. Connect the jweb outlet to parse messages for sound triggering

## Max API

### Input Messages (Max → jweb)

| Message | Description | Example |
|---------|-------------|---------|
| `trigger` | Launch a fish | `trigger` |
| `gravity <float>` | Set gravity (100-800) | `gravity 400` |
| `velocity <float>` | Set launch velocity (200-700) | `velocity 450` |
| `angle <float>` | Set launch angle in degrees | `angle -60` |
| `scale <float>` | Set element scale (0.5-3.0) | `scale 1.5` |
| `leafAngle <int> <float>` | Set specific leaf angle | `leafAngle 3 45` |
| `resetLeaves` | Reset all leaf angles | `resetLeaves` |
| `dampening <float>` | Set bounce dampening (0-1) | `dampening 0.9` |

### Output Messages (jweb → Max)

All outputs are space-separated values, easily parsed with `route` and `unpack`.

| Message | Format | Description |
|---------|--------|-------------|
| `launch` | `launch <velocity> <angle> <x> <y>` | Fish launched |
| `leaf_hit` | `leaf_hit <leaf_id> <angle> <impact_force> <heat>` | Fish hit a leaf |
| `splash` | `splash <x> <y> <magnitude>` | Fish entered water |

#### Heat System

Leaves track a "heat" value from 0.0 to 1.0:

- **0.0** = Green (cold, no recent hits)
- **0.33** = Yellow
- **0.66** = Orange
- **1.0** = Red (hot, many hits)

Each hit adds +0.15 heat. Leaves slowly cool down over time (-0.05/sec). Use the heat value to modulate sound parameters like filter cutoff, distortion, or pitch.

**Example Max patch for parsing:**
```
[jweb]
|
[route launch leaf_hit splash]
|         |              |
[unpack i i i i]  [unpack i i i f]  [unpack i i f]
```

### Leaf IDs

Leaves are numbered 0-5 (3 pairs):
- Even numbers (0, 2, 4) = left side leaves
- Odd numbers (1, 3, 5) = right side leaves
- 0-1 = top pair (smallest)
- 2-3 = middle pair
- 4-5 = bottom pair (largest)

## GUI Controls

The GUI panel is hidden by default. Click the small arrow (◀) in the top-right corner to toggle.

**Physics**
- **Gravity**: Controls how fast fish fall (100-800)
- **Velocity**: Launch speed (200-700)
- **Angle**: Launch angle in degrees (-80 to -20)
- **Bounce**: How bouncy the collisions are (0.1-0.99)

**Display**
- **Scale**: Size of all elements (0.5-3.0) - useful for small jweb windows

**Actions**
- **Launch Fish**: Trigger a fish launch
- **Reset Angles**: Reset all leaves to default angles
- **Reset Colors**: Reset leaf heat/colors to green

## Interaction

- **Click/drag launch leaf** (left side): Aim and launch fish
- **Click water area** (left side): Launch fish
- **Drag any leaf**: Rotate to adjust bounce angle
- **Leaves change color** when hit: green → yellow → orange → red

## For Small Windows (Max for Live)

When using in a small jweb (e.g., Max for Live device):

1. Set `scale` to adjust element sizes: `scale 0.8` or `scale 1.5`
2. The GUI automatically scales for small screens
3. Recommended minimum size: 296 x 168 pixels

## Files

```
hanenbow-lite/
├── index.html      # Entry point for jweb
├── bundle.js       # All game code (single file, no build needed)
├── style.css       # Styling
├── package.json    # Project metadata
└── README.md       # This file
```

## Technical Notes

- No build step required - runs directly in browser/jweb
- Uses HTML5 Canvas for rendering
- 60fps animation via requestAnimationFrame
- All audio triggering happens in Max (no sounds in the webpage)
- Animated bubbles float in the background

## License

MIT
