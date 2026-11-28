// leaflet.markercluster s'accroche au `L` global : à importer juste avant lui (ordre des imports conservé).

import L from "leaflet";

(globalThis as { L?: typeof L }).L = L;
