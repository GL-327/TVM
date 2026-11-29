#pragma once

// The TVM Premium library as catalogue items. Each finished torrent becomes one
// item, using its playable file list.

#include <vector>

#include "catalog/media_item.h"
#include "catalog/premium.h"

namespace tvm::catalog {

std::vector<MediaItem> LibraryItems(const std::vector<premium::Torrent>& torrents);

}  // namespace tvm::catalog
