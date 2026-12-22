// Kernel sample: a weather definition (ARCHITECTURE 3.8). It emits one preset at `rate` per second across the view.
import { defineWeather } from '../../core/registry.js';

defineWeather('zz_kernel_motes', { fx: 'zz_kernel_mote', rate: 6 });
