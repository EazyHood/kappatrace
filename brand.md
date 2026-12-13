# KappaTrace

For subnet operators reviewing how an epoch changed miner incentives. The first screen should let an engineer identify the largest move, trace its inputs and check the replay against the recorded distribution. The second task is a reproducible regression check before changing validator code.

The mark uses two crossing tracks with square ends. Both tracks start and stop at measured heights, like the ribbons in the ranking view. Use mineral green for the action, blue-green for a gain and iron oxide for a loss. A sign and a number accompany each direction. Use a warm white page, mineral-gray rules and near-black type. The dark theme keeps the same chart semantics.

IBM Plex Sans carries instructions and headings. IBM Plex Mono is reserved for observations, identifiers and command lines. Chart labels stay aligned when values change. Emphasize the selected ribbon without hiding its neighbors. All readouts label whether their source is a block, a replay or a hypothetical setting.

The interface is a static, keyboard-operable browser tool. It shares its model with the Node CLI. The complete demo runs without an account and submitted files stay in memory.
