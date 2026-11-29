#include "ui/premium_screen.h"

#include <algorithm>
#include <utility>

#include "ui/widget.h"

namespace tvm::ui {

namespace {

constexpr double kSafeXRem = 2.5;
constexpr double kSafeYRem = 1.5;

// The layout, in rems from the top of the screen's content.
constexpr double kLedeTopRem = 5.0;
constexpr double kLedeHeightRem = 4.5;
constexpr double kContentWidthRem = 64.0;
constexpr double kRowsTopRem = 10.0;
constexpr double kRowPitchRem = 3.0;
constexpr double kRowHeightRem = 2.5;
constexpr double kRowLabelWidthRem = 16.0;
constexpr double kMessageHeightRem = 1.5;
constexpr double kButtonsTopRem = 19.0;
constexpr double kButtonHeightRem = 3.5;
constexpr double kButtonGapRem = 1.5;
constexpr double kButtonWidthRem = 18.0;

constexpr char kTermsKey[] = "terms";

constexpr char kLede[] =
    "TVM Premium is managed automatically through your TVM account. Use only content you are "
    "authorised to watch.";

}  // namespace

PremiumScreen::PremiumScreen() = default;

void PremiumScreen::Layout(double width, double height) {
    width_ = width;
    height_ = height;
}

void PremiumScreen::SetView(PremiumView view) {
    view_ = std::move(view);
    const std::vector<std::string> items = Items();
    if (std::find(items.begin(), items.end(), focused_) == items.end()) {
        focused_ = items.empty() ? std::string(kTermsKey) : items.front();
    }
}

std::vector<std::pair<std::string, std::string>> PremiumScreen::Facts() const {
    std::vector<std::pair<std::string, std::string>> facts;
    std::string status;
    if (!view_.loaded) {
        status = "...";
    } else if (view_.error == "needs-auth") {
        status = "Your TVM Premium key isn't working.";
    } else if (view_.error == "expired") {
        status = "TVM Premium has run out.";
    } else if (view_.error == "rate-limited") {
        status = "TVM Premium is busy. Try again in a minute.";
    } else if (view_.error == "not-ready") {
        status = "Can't reach TVM to set up TVM Premium.";
    } else if (view_.error == "unreachable") {
        status = "Unavailable";
    } else if (!view_.configured) {
        status = "TVM Premium is off for this account.";
    } else if (view_.premium) {
        status = "TVM Premium is on";
    } else {
        status = "TVM Premium has run out.";
    }
    facts.emplace_back("Status", status);
    return facts;
}

std::vector<std::string> PremiumScreen::Items() const {
    return {kTermsKey};
}

std::optional<Box> PremiumScreen::BoxOf(const std::string& key) const {
    const Metrics metrics{ViewportRem(width_, height_)};
    double x = metrics.Rem(kSafeXRem);
    const double y = metrics.Rem(kSafeYRem) + metrics.Rem(kButtonsTopRem);
    for (const std::string& item : Items()) {
        const double width = metrics.Rem(kButtonWidthRem);
        if (item == key) return Box{x, y, width, metrics.Rem(kButtonHeightRem)};
        x += width + metrics.Rem(kButtonGapRem);
    }
    return std::nullopt;
}

std::string PremiumScreen::LabelOf(const std::string& /*key*/) const {
    return "Privacy & terms";
}

bool PremiumScreen::Tick(double nowMs) {
    clockMs_ = nowMs;
    buttonFocus_.Track(focused_, focusHidden_, nowMs, motion_);
    return Animating();
}

bool PremiumScreen::Animating() const {
    return buttonFocus_.Animating(clockMs_);
}

void PremiumScreen::Paint(Painter& painter) const {
    const Metrics metrics{ViewportRem(width_, height_)};
    const bool light = tokens::kBackground.r > 0.5;
    painter.FillRoundRect(Box{0.0, 0.0, width_, height_}, 0.0, light ? Rgb(0xF6F8FC, 0.54) : Rgb(0x050914, 0.36));

    const double x = metrics.Rem(kSafeXRem);
    const double kickerY = metrics.Rem(kSafeYRem);
    const double contentWidth = std::min(width_ - 2.0 * x, metrics.Rem(kContentWidthRem));
    painter.Text(Box{x, kickerY, width_ - 2.0 * x, metrics.Rem(1.0)}, "Account and streaming",
                 TextStyle{metrics.Rem(0.8125), false}, tokens::kTextFaint);
    // Tall enough for the descenders, which the text clip would otherwise cut.
    painter.Text(Box{x, kickerY + metrics.Rem(1.0), width_ - 2.0 * x, metrics.Rem(3.25)}, "TVM Premium",
                 TextStyle{metrics.Rem(2.75), true}, tokens::kText);
    painter.Paragraph(Box{x, kickerY + metrics.Rem(kLedeTopRem), contentWidth, metrics.Rem(kLedeHeightRem)}, kLede,
                      TextStyle{metrics.Rem(1.0625), false}, tokens::kTextMuted);

    double top = kickerY + metrics.Rem(kRowsTopRem);
    for (const auto& [label, value] : Facts()) {
        const Box row{x, top, contentWidth, metrics.Rem(kRowHeightRem)};
        GlassStyle rowGlass;
        rowGlass.kind = GlassKind::Panel;
        rowGlass.reduceTransparency = tokens::reduceTransparency;
        rowGlass.tint = tokens::kSurface;
        painter.Glass(row, metrics.Rem(0.5), rowGlass);
        painter.Text(Box{row.x + metrics.Rem(1.0), row.y, metrics.Rem(kRowLabelWidthRem), row.height}, label,
                     TextStyle{metrics.Rem(1.0625), false}, tokens::kTextMuted);
        painter.Text(Box{row.x + metrics.Rem(kRowLabelWidthRem), row.y,
                         row.width - metrics.Rem(kRowLabelWidthRem + 1.0), row.height},
                     value, TextStyle{metrics.Rem(1.0625), false}, tokens::kText);
        top += metrics.Rem(kRowPitchRem);
    }

    if (!view_.message.empty()) {
        painter.Text(Box{x, top + metrics.Rem(0.25), contentWidth, metrics.Rem(kMessageHeightRem)}, view_.message,
                     TextStyle{metrics.Rem(1.0625), false}, tokens::kTextMuted);
    }

    for (const std::string& key : Items()) {
        const std::optional<Box> box = BoxOf(key);
        const ButtonLook look{false, ShowsFocus(focused_, key), buttonFocus_.Amount(key, clockMs_)};
        if (box.has_value()) DrawButton(painter, metrics, *box, LabelOf(key), look);
    }
}

bool PremiumScreen::Navigate(nav::Direction direction, double /*nowMs*/) {
    const std::vector<std::string> items = Items();
    const auto current = std::find(items.begin(), items.end(), focused_);
    if (current == items.end()) return false;
    if (direction == nav::Direction::Right && current + 1 != items.end()) {
        focused_ = *(current + 1);
        return true;
    }
    if (direction == nav::Direction::Left && current != items.begin()) {
        focused_ = *(current - 1);
        return true;
    }
    return false;
}

std::optional<Command> PremiumScreen::Select(double /*nowMs*/) {
    return Activate(focused_);
}

std::optional<std::string> PremiumScreen::FocusedKey() const {
    return focused_;
}

bool PremiumScreen::FocusItem(const std::string& key, double /*nowMs*/, bool /*withCamera*/) {
    const std::vector<std::string> items = Items();
    if (key == focused_ || std::find(items.begin(), items.end(), key) == items.end()) return false;
    focused_ = key;
    return true;
}

std::optional<std::string> PremiumScreen::ItemAt(double x, double y) const {
    for (const std::string& key : Items()) {
        const std::optional<Box> box = BoxOf(key);
        if (box.has_value() && x >= box->x && x < box->Right() && y >= box->y && y < box->Bottom()) return key;
    }
    return std::nullopt;
}

std::optional<Command> PremiumScreen::ActivateItem(const std::string& key, double /*nowMs*/) {
    const std::vector<std::string> items = Items();
    if (std::find(items.begin(), items.end(), key) == items.end()) return std::nullopt;
    focused_ = key;
    return Activate(key);
}

std::optional<Command> PremiumScreen::Activate(const std::string& key) const {
    if (view_.busy) return std::nullopt;
    if (key == kTermsKey) {
        Command command;
        command.name = "legal";
        return command;
    }
    return std::nullopt;
}

}  // namespace tvm::ui
