import * as migration_20261204_084607_initial from './20261204_084607_initial';
import * as migration_20261204_103554_orders from './20261204_103554_orders';
import * as migration_20261204_103849_order_refunds from './20261204_103849_order_refunds';
import * as migration_20261204_104155_cod_limit from './20261204_104155_cod_limit';
import * as migration_20261204_104947_delivery_notifications from './20261204_104947_delivery_notifications';
import * as migration_20261204_105549_customer_addresses from './20261204_105549_customer_addresses';
import * as migration_20261204_202642_embedding_jobs from './20261204_202642_embedding_jobs';
import * as migration_20261204_203210_channels from './20261204_203210_channels';
import * as migration_20261204_204220_refunds from './20261204_204220_refunds';
import * as migration_20261204_204759_reviews from './20261204_204759_reviews';
import * as migration_20261204_213840_legacy_import from './20261204_213840_legacy_import';
import * as migration_20261205_vector_search from './20261205_vector_search';
import * as migration_20261206_title_trigram from './20261206_title_trigram';
import * as migration_20261206_channel_jobs from './20261206_channel_jobs';

import * as migration_20261222_color_variants from './20261222_color_variants';
import * as migration_20261222_ai_budget from './20261222_ai_budget';

export const migrations = [
  {
    up: migration_20261204_084607_initial.up,
    down: migration_20261204_084607_initial.down,
    name: '20261204_084607_initial',
  },
  {
    up: migration_20261204_103554_orders.up,
    down: migration_20261204_103554_orders.down,
    name: '20261204_103554_orders',
  },
  {
    up: migration_20261204_103849_order_refunds.up,
    down: migration_20261204_103849_order_refunds.down,
    name: '20261204_103849_order_refunds',
  },
  {
    up: migration_20261204_104155_cod_limit.up,
    down: migration_20261204_104155_cod_limit.down,
    name: '20261204_104155_cod_limit',
  },
  {
    up: migration_20261204_104947_delivery_notifications.up,
    down: migration_20261204_104947_delivery_notifications.down,
    name: '20261204_104947_delivery_notifications',
  },
  {
    up: migration_20261204_105549_customer_addresses.up,
    down: migration_20261204_105549_customer_addresses.down,
    name: '20261204_105549_customer_addresses',
  },
  {
    up: migration_20261204_202642_embedding_jobs.up,
    down: migration_20261204_202642_embedding_jobs.down,
    name: '20261204_202642_embedding_jobs',
  },
  {
    up: migration_20261204_203210_channels.up,
    down: migration_20261204_203210_channels.down,
    name: '20261204_203210_channels',
  },
  {
    up: migration_20261204_204220_refunds.up,
    down: migration_20261204_204220_refunds.down,
    name: '20261204_204220_refunds',
  },
  {
    up: migration_20261204_204759_reviews.up,
    down: migration_20261204_204759_reviews.down,
    name: '20261204_204759_reviews',
  },
  {
    up: migration_20261204_213840_legacy_import.up,
    down: migration_20261204_213840_legacy_import.down,
    name: '20261204_213840_legacy_import',
  },
  {
    up: migration_20261205_vector_search.up,
    down: migration_20261205_vector_search.down,
    name: '20261205_vector_search'
  },
  {
    up: migration_20261206_title_trigram.up,
    down: migration_20261206_title_trigram.down,
    name: '20261206_title_trigram',
  },
  {
    up: migration_20261206_channel_jobs.up,
    down: migration_20261206_channel_jobs.down,
    name: '20261206_channel_jobs',
  },
  {
    up: migration_20261222_color_variants.up,
    down: migration_20261222_color_variants.down,
    name: '20261222_color_variants',
  },
  {
    up: migration_20261222_ai_budget.up,
    down: migration_20261222_ai_budget.down,
    name: '20261222_ai_budget',
  },
];
