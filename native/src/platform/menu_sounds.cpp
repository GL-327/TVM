#include "platform/menu_sounds.h"

#include <windows.h>
#include <mmsystem.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace tvm::platform {
namespace {

constexpr int kRate = 44100;

std::vector<std::uint8_t> Synth(double from, double to, double seconds, double volume) {
    const int frames = static_cast<int>(kRate * seconds);
    std::vector<std::uint8_t> wav(44 + frames * 2);
    auto put32 = [&](size_t at, std::uint32_t v) { std::memcpy(wav.data() + at, &v, 4); };
    auto put16 = [&](size_t at, std::uint16_t v) { std::memcpy(wav.data() + at, &v, 2); };
    std::memcpy(wav.data(), "RIFF", 4);
    put32(4, static_cast<std::uint32_t>(36 + frames * 2));
    std::memcpy(wav.data() + 8, "WAVEfmt ", 8);
    put32(16, 16);
    put16(20, 1);
    put16(22, 1);
    put32(24, kRate);
    put32(28, kRate * 2);
    put16(32, 2);
    put16(34, 16);
    std::memcpy(wav.data() + 36, "data", 4);
    put32(40, static_cast<std::uint32_t>(frames * 2));
    double phase = 0.0;
    constexpr double kTau = 6.283185307179586;
    for (int i = 0; i < frames; ++i) {
        const double t = static_cast<double>(i) / frames;
        phase += kTau * (from + (to - from) * t) / kRate;
        const double attack = (std::min)(1.0, i / (kRate * 0.002));
        const double sample = (std::sin(phase) * 0.8 + std::sin(2 * phase) * 0.2) * attack * std::exp(-5.5 * t) * volume;
        put16(44 + i * 2, static_cast<std::uint16_t>(static_cast<std::int16_t>(std::lround((std::clamp)(sample, -1.0, 1.0) * 32767))));
    }
    return wav;
}

const std::array<std::vector<std::uint8_t>, 3>& Voices() {
    static const std::array<std::vector<std::uint8_t>, 3> voices{
        Synth(1900, 1500, 0.045, 0.22),
        Synth(1100, 1650, 0.085, 0.32),
        Synth(900, 600, 0.075, 0.26),
    };
    return voices;
}

}  // namespace

void PlayMenuSound(MenuSound sound) {
    const auto& voice = Voices()[static_cast<size_t>(sound)];
    PlaySoundW(reinterpret_cast<LPCWSTR>(voice.data()), nullptr, SND_MEMORY | SND_ASYNC | SND_NODEFAULT);
}

}  // namespace tvm::platform
