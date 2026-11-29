#pragma once

// TVM Premium, from Settings. Status-only screen: shows whether TVM Premium is
// on or off for this account (managed automatically by the accounts service),
// or any active error. Never shows a key input, date, plan, or expiry.

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "ui/button_focus.h"
#include "ui/screen_base.h"

namespace tvm::ui {

// What the screen shows. The app fills it in from the TVM Premium status.
struct PremiumView {
    // False until the first answer arrives. Until then the status reads "...".
    bool loaded = false;
    bool configured = false;
    bool premium = false;
    // "", "needs-auth", "expired", "rate-limited", "not-ready", or "unreachable".
    std::string error;
    // A refresh is in flight.
    bool busy = false;
    // One line of feedback about the last refresh.
    std::string message;

    bool operator==(const PremiumView&) const = default;
};

class PremiumScreen final : public ScreenBase {
public:
    PremiumScreen();

    void Layout(double width, double height) override;
    void Paint(Painter& painter) const override;
    bool Tick(double nowMs) override;
    bool Animating() const override;
    // The ribbon stage is only for the Hub and the profile chooser.
    bool ShowsStage() const override { return false; }

    void SetView(PremiumView view);
    const PremiumView& view() const { return view_; }

    // The status rows in the order they are drawn, as label and value.
    std::vector<std::pair<std::string, std::string>> Facts() const;

    bool Navigate(nav::Direction direction, double nowMs) override;
    std::optional<Command> Select(double nowMs) override;
    std::optional<std::string> FocusedKey() const override;
    bool FocusItem(const std::string& key, double nowMs, bool withCamera) override;
    std::optional<std::string> ItemAt(double x, double y) const override;
    std::optional<Command> ActivateItem(const std::string& key, double nowMs) override;

private:
    std::vector<std::string> Items() const;
    std::optional<Box> BoxOf(const std::string& key) const;
    std::optional<Command> Activate(const std::string& key) const;
    std::string LabelOf(const std::string& key) const;

    PremiumView view_;
    std::string focused_ = "terms";
    ButtonFocusSet buttonFocus_;
    double clockMs_ = 0.0;
    double width_ = 0.0;
    double height_ = 0.0;
};

}  // namespace tvm::ui
