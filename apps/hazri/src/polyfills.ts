// Functions that browsers on Android 5 to 8 are missing. Must be the first import in main.tsx.
import 'core-js/es/global-this';
import 'core-js/es/array';
import 'core-js/es/object';
import 'core-js/es/string';
import 'core-js/es/promise';
import 'core-js/web/queue-microtask';
import 'core-js/web/structured-clone';
import './lib/bigint.ts';
