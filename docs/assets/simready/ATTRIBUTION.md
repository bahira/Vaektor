# NVIDIA SimReady Assets — Attribution (CC-BY-4.0)

The 10 static glTF 2.0 (`.glb`) PBR prop assets in this directory originate from **NVIDIA SimReady Assets**, licensed under the **Creative Commons Attribution 4.0 International License (CC-BY-4.0)**.

- **Original Author & Dataset**: NVIDIA Corporation — [nvidia/simready-assets](https://huggingface.co/datasets/nvidia/simready-assets)
- **Uncompressed glTF 2.0 (`engine/`) Export Mirror**: [codepawl/simready-glb](https://huggingface.co/datasets/codepawl/simready-glb)
- **License**: [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/)

## Included Assets

| Local File | Source Asset ID | Triangles | Role in Chrono-Aether |
|---|---|---:|---|
| `crate_plywood_a04.glb` | `crate_plywood_a04` | 3,542 | Destructible & market plywood cargo crates (`zeal_plaza`, `mist_village`, `midgar_slums`) |
| `decor_candle_n01.glb` | `decor_candle_n01` | 9,346 | Cast-iron candlesticks & altar candles (`zeal_plaza`, `mist_village`, `esper_sanctuary`, `farplane_steps`) |
| `decor_candle_a01.glb` | `decor_candle_a01` | 9,804 | Sculpted bronze/wax altar candles (`zeal_plaza`, `esper_sanctuary`, `farplane_steps`) |
| `kitchenware_jug_h01.glb` | `kitchenware_jug_h01` | 8,360 | Hand-carved dark wooden urns/jugs (`zeal_plaza`, `mist_village`, `esper_sanctuary`) |
| `furniture_table_coffee_low_a01.glb` | `furniture_table_coffee_low_a01` | 9,908 | Walnut & dark-steel artisan/inn tables (`zeal_plaza`, `mist_village`) |
| `pallet_a01.glb` | `pallet_a01` | 2,052 | Timber cargo pallets grounding crates & dock supplies (`zeal_plaza`, `mist_village`, `midgar_slums`) |
| `barrier_fence_metal_a02.glb` | `barrier_fence_metal_a02` | 3,388 | Bolted yellow industrial Mako trench guardrails (`midgar_slums`, `mako_core`) |
| `hvac_vent_system_straight_a01.glb` | `hvac_vent_system_straight_a01` | 9,104 | Gunmetal industrial refinery ducts (`midgar_slums`, `mako_core`) |
| `structure_beam_a01.glb` | `structure_beam_a01` | 11,732 | Riveted structural steel I-beam girders (`midgar_slums`, `mako_core`) |
| `table_metal_stainless_a03.glb` | `table_metal_stainless_a03` | 13,912 | Brushed-steel forge & lab workbenches (`midgar_slums`, `mako_core`) |

Changes made at runtime and build time: Embedded JPEG PBR textures exceeding `512px` were downscaled to `512×512` (`q=82`, preserving exact mesh geometry, UVs, normals, and zero glTF extensions; total bundle `5.79 MB → 3.27 MB`). At runtime, VÆKTOR centers each mesh's XZ footprint at `0`, grounds `minY` to `0`, computes orthogonalized UV tangents, and lights the embedded JPEG Albedo/Normal/ORM maps with Chrono-Aether's era-calibrated Cook-Torrance GGX PBR shader (`docs/chrono-aether/glb-props.mjs`).
