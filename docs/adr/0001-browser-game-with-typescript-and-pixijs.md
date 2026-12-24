# Browser game with TypeScript and PixiJS

The game is top-down 2D, needs a few hundred passengers on screen at most, and should be shareable by link on a desktop computer. We chose TypeScript with PixiJS over a full game engine, accepting that we build some game basics ourselves.

The game was first meant for desktop computers only. Since December 2026 it is also playable on phones, with the same page and the same panels, moved by CSS. See the [design](../superpowers/specs/2026-12-23-phone-layout-design.md).

## Considered Options

- **Unreal with Blender**: aimed at realistic 3D, and Unreal 5 has no built-in browser export.
- **Godot**: strong at 2D, but adds an editor to learn and a heavier web download.
- **Unity**: more to learn than a 2D game of this size needs.
