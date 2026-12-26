# Repository Research

This document reviews the seven open-source repositories inspected prior to building **Noobs-Ways**, respecting all licenses and attribution requirements.

| Repository | License | Findings & Decision |
| --- | --- | --- |
| `mrdoob/three.js` | **MIT** | Core WebGL/PBR rendering engine, `RoomEnvironment`, `PMREMGenerator`, `InstancedMesh`, and `PCFSoftShadowMap`. **Used directly via npm (`three`).** |
| `gkjohnson/threejs-sandbox` | **MIT** | Reference for Three.js performance, geometry optimization, and shader patterns. Concepts inform instancing and material reuse; no verbatim files copied. |
| `OpenDCAI/GameFactory-3A` | **Apache-2.0** | Reference for modular automated game architectures and separation of simulation from presentation. Original TypeScript implementation used. |
| `srizzon/git-city` | Custom / Three.js scene demo | Demonstrates procedural low-poly geometry layout ideas. **No code copied**; dungeon layout and props are written from scratch for fantasy interiors. |
| `trekhleb/self-parking-car-evolution` | **MIT** | Deterministic simulation loop inspiration (decoupling simulation ticks from rendering FPS). Not directly applicable to fantasy RPG combat. |
| `jscastro76/threebox` | **GPL-3.0-or-later** | **Rejected / Not used.** Copyleft license is incompatible with permissive distribution and geospatial mapbox functionality is irrelevant to a dungeon RPG. |
| `oguzeroglu/ROYGBIV` | **MIT** | Historical WebGL engine patterns noted. **Not imported** because modern Three.js provides stronger WebGL2/PBR support and active maintenance. |

## Asset Licensing

All 3D models, textures (`CanvasTexture`), SVG hero portraits, and PWA icons are **100% original and procedurally generated** at runtime or build time with zero external copyrighted assets.
