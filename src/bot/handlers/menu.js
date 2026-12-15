import '../../../settings.js';
import menuRegistry from '../../services/menu-registry.js';

// The whole `.menu` family — global.menuXXX, global.allmenu, global.mainmenu, menugc —
// is derived from the live plugin registry instead of hand-written lists. Every plugin folder
// becomes a category, commands are grouped per category and sorted alphabetically, and unknown
// folders are auto-promoted. See src/services/menu-registry.js and src/core/plugins.js (notifyMenuRefresh).
menuRegistry.installGlobalMenus();
