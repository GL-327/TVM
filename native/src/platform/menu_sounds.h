#pragma once

namespace tvm::platform {

// Soft interface clicks for remote and keyboard navigation (move, select, back).
// Synthesised once into in-memory WAVs and played asynchronously; Settings > Menu sounds turns them off.
enum class MenuSound { Move, Select, Back };

void PlayMenuSound(MenuSound sound);

}  // namespace tvm::platform
