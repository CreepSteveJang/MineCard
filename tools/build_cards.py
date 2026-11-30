#!/usr/bin/env python3
"""
Génère la base de cartes MineCard à partir des données officielles Minecraft
(PrismarineJS/minecraft-data + fichiers de langue + rendus mc.nerothe.com).

Usage: python3 tools/build_cards.py
"""
from __future__ import annotations

import json
import os
import re
import shutil
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "tools" / "source"
OUT = ROOT / "data" / "cards.js"
ART_DIR = ROOT / "assets" / "cards"
VERSION = "1.21.4"

SOURCE.mkdir(parents=True, exist_ok=True)
ART_DIR.mkdir(parents=True, exist_ok=True)

FILES = {
    "items.json": f"https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/pc/{VERSION}/items.json",
    "entities.json": f"https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/pc/{VERSION}/entities.json",
    "fr_fr.json": f"https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/{VERSION}/assets/minecraft/lang/fr_fr.json",
}


def ensure_sources() -> None:
    for name, url in FILES.items():
        dest = SOURCE / name
        if not dest.exists() or dest.stat().st_size < 1000:
            print(f"Téléchargement de {name}…")
            urllib.request.urlretrieve(url, dest)


RARITIES = ["common", "uncommon", "rare", "super", "ultra", "legendary"]
RARITY_FR = {
    "common": "Commun",
    "uncommon": "Peu Commun",
    "rare": "Rare",
    "super": "Super Rare",
    "ultra": "Ultra Rare",
    "legendary": "Légendaire",
}
RARITY_VALUE = {"common": 1, "uncommon": 2, "rare": 5, "super": 12, "ultra": 35, "legendary": 120}

# ---------------------------------------------------------------------------
# Raretés des créatures
# ---------------------------------------------------------------------------
ENTITY_RARITY = {
    # Légendaires
    "ender_dragon": "legendary",
    "wither": "legendary",
    "warden": "legendary",
    "giant": "legendary",
    # Ultra rares
    "elder_guardian": "ultra",
    "evoker": "ultra",
    "illusioner": "ultra",
    # Super rares
    "ravager": "super",
    "shulker": "super",
    "breeze": "super",
    "creaking": "super",
    "sniffer": "super",
    "piglin_brute": "super",
    # Rares
    "ghast": "rare",
    "blaze": "rare",
    "witch": "rare",
    "enderman": "rare",
    "phantom": "rare",
    "vex": "rare",
    "wither_skeleton": "rare",
    "zombie_horse": "rare",
    "skeleton_horse": "rare",
    "allay": "rare",
    "guardian": "rare",
    "iron_golem": "rare",
    # Peu communs
    "creeper": "uncommon",
    "drowned": "uncommon",
    "husk": "uncommon",
    "stray": "uncommon",
    "bogged": "uncommon",
    "cave_spider": "uncommon",
    "endermite": "uncommon",
    "magma_cube": "uncommon",
    "slime": "uncommon",
    "piglin": "uncommon",
    "zombified_piglin": "uncommon",
    "zombie_villager": "uncommon",
    "pillager": "uncommon",
    "vindicator": "uncommon",
    "hoglin": "uncommon",
    "zoglin": "uncommon",
    "axolotl": "uncommon",
    "bee": "uncommon",
    "camel": "uncommon",
    "donkey": "uncommon",
    "mule": "uncommon",
    "horse": "uncommon",
    "fox": "uncommon",
    "frog": "uncommon",
    "glow_squid": "uncommon",
    "goat": "uncommon",
    "llama": "uncommon",
    "trader_llama": "uncommon",
    "mooshroom": "uncommon",
    "ocelot": "uncommon",
    "panda": "uncommon",
    "parrot": "uncommon",
    "polar_bear": "uncommon",
    "turtle": "uncommon",
    "wandering_trader": "uncommon",
    "wolf": "uncommon",
    "armadillo": "uncommon",
    "dolphin": "uncommon",
    "tropical_fish": "uncommon",
    "pufferfish": "uncommon",
    "snow_golem": "uncommon",
    "strider": "uncommon",
    # Communs
    "skeleton": "common",
    "zombie": "common",
    "spider": "common",
    "chicken": "common",
    "cow": "common",
    "pig": "common",
    "sheep": "common",
    "rabbit": "common",
    "salmon": "common",
    "cod": "common",
    "squid": "common",
    "bat": "common",
    "cat": "common",
    "villager": "common",
    "tadpole": "common",
    "silverfish": "common",
}

# ---------------------------------------------------------------------------
# Raretés explicites des items
# ---------------------------------------------------------------------------
LEGENDARY_ITEMS = {
    "air", "bedrock", "barrier", "light", "structure_void", "command_block",
    "chain_command_block", "repeating_command_block", "structure_block", "jigsaw",
    "debug_stick", "knowledge_book", "reinforced_deepslate",
    "netherite_ingot", "netherite_block", "netherite_sword", "netherite_pickaxe",
    "netherite_axe", "netherite_shovel", "netherite_hoe", "netherite_helmet",
    "netherite_chestplate", "netherite_leggings", "netherite_boots",
    "netherite_upgrade_smithing_template", "elytra", "totem_of_undying", "beacon",
    "conduit", "dragon_egg", "dragon_head", "nether_star", "enchanted_golden_apple",
    "mace", "heavy_core", "silence_armor_trim_smithing_template", "heart_of_the_sea",
}

ULTRA_ITEMS = {
    "trident", "end_crystal", "respawn_anchor", "end_portal_frame", "enchanted_book",
    "player_head", "budding_amethyst", "ominous_trial_key",
    "music_disc_pigstep", "music_disc_5", "music_disc_relic", "music_disc_creator",
    "music_disc_creator_music_box", "music_disc_precipice",
}

SUPER_ITEMS = {
    "diamond", "diamond_block", "diamond_ore", "deepslate_diamond_ore",
    "diamond_sword", "diamond_pickaxe", "diamond_axe", "diamond_shovel", "diamond_hoe",
    "diamond_helmet", "diamond_chestplate", "diamond_leggings", "diamond_boots",
    "diamond_horse_armor", "ancient_debris", "netherite_scrap", "nether_star",
    "shulker_shell", "wither_skeleton_skull", "ghast_tear", "breeze_rod",
    "sculk_catalyst", "sculk_shrieker", "creaking_heart", "vault", "sniffer_egg",
    "flow_armor_trim_smithing_template", "bolt_armor_trim_smithing_template",
    "enchanting_table", "music_disc_13", "music_disc_cat", "music_disc_blocks",
    "music_disc_chirp", "music_disc_far", "music_disc_mall", "music_disc_mellohi",
    "music_disc_stal", "music_disc_strad", "music_disc_ward", "music_disc_11",
    "music_disc_wait", "music_disc_otherside",
}

RARE_ITEMS = {
    "emerald", "emerald_block", "emerald_ore", "deepslate_emerald_ore",
    "golden_apple", "golden_horse_armor", "obsidian", "crying_obsidian",
    "ender_pearl", "ender_eye", "blaze_rod", "magma_cream", "dragon_breath",
    "chorus_flower", "nautilus_shell", "turtle_helmet", "turtle_scute",
    "turtle_egg", "armadillo_scute", "wolf_armor", "phantom_membrane",
    "echo_shard", "amethyst_cluster", "sculk_sensor", "calibrated_sculk_sensor",
    "spawner", "trial_spawner", "trial_key", "ominous_bottle", "crafter",
    "lodestone", "recovery_compass", "experience_bottle", "name_tag", "saddle",
    "goat_horn", "disc_fragment_5", "music_disc_pigstep", "shulker_box",
    "shulker_shell", "sponge", "wet_sponge", "crying_obsidian",
    "zombie_head", "skeleton_skull", "creeper_head", "piglin_head",
    "splash_potion", "lingering_potion", "tipped_arrow", "enchanted_book",
    "tinted_glass", "sniffer_egg", "frogspawn", "glow_item_frame",
    "decorated_pot", "flower_banner_pattern", "creeper_banner_pattern",
    "skull_banner_pattern", "mojang_banner_pattern", "globe_banner_pattern",
    "piglin_banner_pattern", "flow_banner_pattern", "guster_banner_pattern",
    "field_masoned_banner_pattern", "bordure_indented_banner_pattern",
    "angler_pottery_sherd", "archer_pottery_sherd", "arms_up_pottery_sherd",
    "blade_pottery_sherd", "brewer_pottery_sherd", "burn_pottery_sherd",
    "danger_pottery_sherd", "explorer_pottery_sherd", "flow_pottery_sherd",
    "friend_pottery_sherd", "guster_pottery_sherd", "heart_pottery_sherd",
    "heartbreak_pottery_sherd", "howl_pottery_sherd", "miner_pottery_sherd",
    "mourner_pottery_sherd", "plenty_pottery_sherd", "prize_pottery_sherd",
    "scrape_pottery_sherd", "sheaf_pottery_sherd", "shelter_pottery_sherd",
    "skull_pottery_sherd", "snort_pottery_sherd",
    "sentry_armor_trim_smithing_template", "dune_armor_trim_smithing_template",
    "coast_armor_trim_smithing_template", "wild_armor_trim_smithing_template",
    "ward_armor_trim_smithing_template", "eye_armor_trim_smithing_template",
    "vex_armor_trim_smithing_template", "tide_armor_trim_smithing_template",
    "snout_armor_trim_smithing_template", "rib_armor_trim_smithing_template",
    "spire_armor_trim_smithing_template", "wayfinder_armor_trim_smithing_template",
    "shaper_armor_trim_smithing_template", "raiser_armor_trim_smithing_template",
    "host_armor_trim_smithing_template",
}

UNCOMMON_ITEMS = {
    "coal", "charcoal", "raw_iron", "raw_gold", "iron_ingot", "gold_ingot",
    "copper_ingot", "iron_block", "gold_block", "copper_block", "lapis_block",
    "redstone_block", "quartz_block", "coal_block", "amethyst_block",
    "lapis_lazuli", "quartz", "amethyst_shard", "redstone", "glowstone_dust",
    "gunpowder", "slime_ball", "blaze_powder", "nether_wart", "flint",
    "brick", "clay_ball", "paper", "book", "sugar", "wheat", "egg",
    "string", "feather", "leather", "bone", "bone_meal", "ink_sac",
    "glow_ink_sac", "cocoa_beans", "honeycomb", "resin_clump",
    "iron_sword", "iron_pickaxe", "iron_axe", "iron_shovel", "iron_hoe",
    "iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots",
    "iron_horse_armor", "chainmail_helmet", "chainmail_chestplate",
    "chainmail_leggings", "chainmail_boots", "golden_sword", "golden_pickaxe",
    "golden_axe", "golden_shovel", "golden_hoe", "golden_helmet",
    "golden_chestplate", "golden_leggings", "golden_boots", "golden_carrot",
    "glistering_melon_slice", "golden_apple", "bow", "crossbow", "shield",
    "spectral_arrow", "wind_charge", "firework_rocket", "firework_star",
    "bucket", "water_bucket", "milk_bucket", "powder_snow_bucket",
    "pufferfish_bucket", "salmon_bucket", "cod_bucket", "tropical_fish_bucket",
    "axolotl_bucket", "tadpole_bucket", "lava_bucket", "compass", "clock",
    "map", "filled_map", "spyglass", "bundle", "lead", "brush",
    "writable_book", "written_book", "flint_and_steel", "shears", "fishing_rod",
    "potion", "glass_bottle", "brewing_stand", "cauldron",
    "ender_chest", "enchanting_table", "anvil", "chipped_anvil", "damaged_anvil",
    "jukebox", "note_block", "bookshelf", "chiseled_bookshelf", "armor_stand",
    "item_frame", "flower_pot", "bell", "lantern", "soul_lantern",
    "campfire", "soul_campfire", "bee_nest", "beehive", "honeycomb_block",
    "honey_block", "slime_block", "glowstone", "sea_lantern", "shroomlight",
    "ochre_froglight", "verdant_froglight", "pearlescent_froglight",
    "magma_block", "gilded_blackstone", "lodestone", "respawn_anchor",
    "scaffolding", "iron_bars", "chain", "tinted_glass",
    "white_bundle", "orange_bundle", "magenta_bundle", "light_blue_bundle",
    "yellow_bundle", "lime_bundle", "pink_bundle", "gray_bundle",
    "light_gray_bundle", "cyan_bundle", "purple_bundle", "blue_bundle",
    "brown_bundle", "green_bundle", "red_bundle", "black_bundle",
}

# Quelques raretés individuelles qui écrasent les catégories automatiques
OVERRIDES = {
    "dragon_breath": "rare",
    "elytra": "legendary",
    "netherite_scrap": "super",
    "nether_star": "legendary",
    "shulker_shell": "super",
    "wither_skeleton_skull": "super",
    "heart_of_the_sea": "legendary",
    "nautilus_shell": "rare",
    "turtle_helmet": "rare",
    "turtle_scute": "rare",
    "armadillo_scute": "rare",
    "wolf_armor": "rare",
    "breeze_rod": "super",
    "heavy_core": "legendary",
    "mace": "legendary",
    "trident": "ultra",
    "end_crystal": "ultra",
    "respawn_anchor": "ultra",
    "end_portal_frame": "ultra",
    "enchanted_book": "ultra",
    "player_head": "ultra",
    "budding_amethyst": "ultra",
    "ominous_trial_key": "ultra",
    "vault": "super",
    "trial_key": "rare",
    "ominous_bottle": "rare",
    "trial_spawner": "rare",
    "creaking_heart": "super",
    "sculk_catalyst": "super",
    "sculk_shrieker": "super",
    "echo_shard": "rare",
    "amethyst_cluster": "rare",
    "sniffer_egg": "super",
    "turtle_egg": "rare",
    "frogspawn": "rare",
    "sponge": "rare",
    "wet_sponge": "rare",
    "crying_obsidian": "rare",
    "obsidian": "rare",
    "ancient_debris": "super",
    "netherite_ingot": "legendary",
    "netherite_block": "legendary",
    "netherite_upgrade_smithing_template": "legendary",
    "silence_armor_trim_smithing_template": "legendary",
    "flow_armor_trim_smithing_template": "super",
    "bolt_armor_trim_smithing_template": "super",
    "enchanting_table": "super",
    "beacon": "legendary",
    "conduit": "legendary",
    "dragon_egg": "legendary",
    "dragon_head": "legendary",
    "totem_of_undying": "legendary",
    "enchanted_golden_apple": "legendary",
    "golden_apple": "rare",
    "golden_horse_armor": "rare",
    "diamond_horse_armor": "super",
    "iron_horse_armor": "uncommon",
    "leather_horse_armor": "common",
    "music_disc_pigstep": "ultra",
    "music_disc_5": "ultra",
    "music_disc_relic": "ultra",
    "music_disc_creator": "ultra",
    "music_disc_creator_music_box": "ultra",
    "music_disc_precipice": "ultra",
    "disc_fragment_5": "rare",
    "air": "legendary",
    "bedrock": "legendary",
    "barrier": "legendary",
    "light": "legendary",
    "structure_void": "legendary",
    "command_block": "legendary",
    "chain_command_block": "legendary",
    "repeating_command_block": "legendary",
    "structure_block": "legendary",
    "jigsaw": "legendary",
    "debug_stick": "legendary",
    "knowledge_book": "legendary",
    "reinforced_deepslate": "legendary",
}

FOOD = {
    "apple", "bread", "porkchop", "cooked_porkchop", "golden_apple",
    "enchanted_golden_apple", "mushroom_stew", "cooked_cod", "cooked_salmon",
    "cake", "cookie", "melon_slice", "dried_kelp", "beef", "cooked_beef",
    "chicken", "cooked_chicken", "rotten_flesh", "spider_eye", "carrot",
    "potato", "baked_potato", "poisonous_potato", "golden_carrot",
    "pumpkin_pie", "rabbit", "cooked_rabbit", "rabbit_stew", "mutton",
    "cooked_mutton", "beetroot", "beetroot_soup", "suspicious_stew",
    "chorus_fruit", "popped_chorus_fruit", "sweet_berries", "glow_berries",
    "honey_bottle", "tropical_fish", "pufferfish", "cod", "salmon",
}

WEAPONS = {
    "bow", "crossbow", "arrow", "spectral_arrow", "tipped_arrow", "trident",
    "mace", "shield", "wind_charge", "snowball", "egg", "firework_rocket",
}
TOOLS = {
    "fishing_rod", "flint_and_steel", "shears", "brush", "spyglass", "compass",
    "recovery_compass", "clock", "map", "filled_map", "lead", "name_tag",
    "saddle", "bundle", "bucket", "water_bucket", "lava_bucket", "milk_bucket",
    "powder_snow_bucket", "pufferfish_bucket", "salmon_bucket", "cod_bucket",
    "tropical_fish_bucket", "axolotl_bucket", "tadpole_bucket", "carrot_on_a_stick",
    "warped_fungus_on_a_stick", "bowl",
}
ARMOR = {
    "leather_helmet", "leather_chestplate", "leather_leggings", "leather_boots",
    "chainmail_helmet", "chainmail_chestplate", "chainmail_leggings", "chainmail_boots",
    "iron_helmet", "iron_chestplate", "iron_leggings", "iron_boots",
    "golden_helmet", "golden_chestplate", "golden_leggings", "golden_boots",
    "diamond_helmet", "diamond_chestplate", "diamond_leggings", "diamond_boots",
    "netherite_helmet", "netherite_chestplate", "netherite_leggings", "netherite_boots",
    "turtle_helmet", "elytra", "wolf_armor", "shield",
    "leather_horse_armor", "iron_horse_armor", "golden_horse_armor", "diamond_horse_armor",
}
POTIONS = {
    "potion", "splash_potion", "lingering_potion", "glass_bottle",
    "experience_bottle", "ominous_bottle", "dragon_breath",
}
MUSIC = {"disc_fragment_5", "goat_horn"}
REDSTONE = {
    "redstone", "redstone_torch", "redstone_block", "repeater", "comparator",
    "piston", "sticky_piston", "observer", "hopper", "dispenser", "dropper",
    "lectern", "target", "lever", "lightning_rod", "daylight_detector",
    "sculk_sensor", "calibrated_sculk_sensor", "tripwire_hook", "trapped_chest",
    "tnt", "redstone_lamp", "note_block", "stone_button", "polished_blackstone_button",
    "oak_button", "spruce_button", "birch_button", "jungle_button", "acacia_button",
    "cherry_button", "dark_oak_button", "pale_oak_button", "mangrove_button",
    "bamboo_button", "crimson_button", "warped_button", "stone_pressure_plate",
    "polished_blackstone_pressure_plate", "light_weighted_pressure_plate",
    "heavy_weighted_pressure_plate", "oak_pressure_plate", "spruce_pressure_plate",
    "birch_pressure_plate", "jungle_pressure_plate", "acacia_pressure_plate",
    "cherry_pressure_plate", "dark_oak_pressure_plate", "pale_oak_pressure_plate",
    "mangrove_pressure_plate", "bamboo_pressure_plate", "crimson_pressure_plate",
    "warped_pressure_plate", "powered_rail", "detector_rail", "rail",
    "activator_rail", "crafter", "copper_bulb", "exposed_copper_bulb",
    "weathered_copper_bulb", "oxidized_copper_bulb", "waxed_copper_bulb",
    "waxed_exposed_copper_bulb", "waxed_weathered_copper_bulb",
    "waxed_oxidized_copper_bulb",
}
TRANSPORT = {
    "minecart", "chest_minecart", "furnace_minecart", "tnt_minecart",
    "hopper_minecart", "command_block_minecart",
}
DECORATION = {
    "painting", "item_frame", "glow_item_frame", "flower_pot", "armor_stand",
    "bell", "lantern", "soul_lantern", "campfire", "soul_campfire", "torch",
    "soul_torch", "end_rod", "candle", "jukebox", "decorated_pot",
    "bookshelf", "chiseled_bookshelf", "scaffolding",
}
SPECIAL = {
    "air", "bedrock", "barrier", "light", "structure_void", "command_block",
    "chain_command_block", "repeating_command_block", "structure_block", "jigsaw",
    "debug_stick", "knowledge_book", "reinforced_deepslate", "spawner",
    "trial_spawner", "vault", "end_portal_frame", "end_crystal", "respawn_anchor",
    "beacon", "conduit", "enchanting_table", "brewing_stand", "dragon_egg",
    "dragon_head", "totem_of_undying", "nether_star", "heavy_core",
    "trial_key", "ominous_trial_key", "sculk_catalyst", "sculk_shrieker",
    "creaking_heart", "firework_rocket", "firework_star", "tnt",
    "enchanted_book", "player_head", "zombie_head", "skeleton_skull",
    "wither_skeleton_skull", "creeper_head", "piglin_head",
}
MATERIALS = {
    "stick", "string", "feather", "gunpowder", "flint", "leather", "brick",
    "clay_ball", "paper", "book", "slime_ball", "egg", "glowstone_dust",
    "ink_sac", "glow_ink_sac", "cocoa_beans", "bone_meal", "bone", "sugar",
    "wheat", "coal", "charcoal", "diamond", "emerald", "lapis_lazuli",
    "quartz", "amethyst_shard", "raw_iron", "iron_ingot", "raw_copper",
    "copper_ingot", "raw_gold", "gold_ingot", "netherite_ingot",
    "netherite_scrap", "nether_star", "nether_wart", "blaze_powder",
    "magma_cream", "ender_pearl", "ender_eye", "ghast_tear", "shulker_shell",
    "nautilus_shell", "heart_of_the_sea", "prismarine_shard",
    "prismarine_crystals", "dragon_breath", "echo_shard", "breeze_rod",
    "heavy_core", "wind_charge", "resin_clump", "disc_fragment_5",
    "nether_brick", "resin_brick", "iron_nugget", "gold_nugget",
    "armor_trim_smithing_template", "netherite_upgrade_smithing_template",
    "sentry_armor_trim_smithing_template", "dune_armor_trim_smithing_template",
    "coast_armor_trim_smithing_template", "wild_armor_trim_smithing_template",
    "ward_armor_trim_smithing_template", "eye_armor_trim_smithing_template",
    "vex_armor_trim_smithing_template", "tide_armor_trim_smithing_template",
    "snout_armor_trim_smithing_template", "rib_armor_trim_smithing_template",
    "spire_armor_trim_smithing_template", "wayfinder_armor_trim_smithing_template",
    "shaper_armor_trim_smithing_template", "raiser_armor_trim_smithing_template",
    "host_armor_trim_smithing_template", "flow_armor_trim_smithing_template",
    "bolt_armor_trim_smithing_template", "silence_armor_trim_smithing_template",
}
NATURE = {
    "short_grass", "fern", "tall_grass", "large_fern", "dead_bush", "azalea",
    "flowering_azalea", "moss_block", "moss_carpet", "pale_moss_block",
    "pale_moss_carpet", "pale_hanging_moss", "hanging_roots", "big_dripleaf",
    "small_dripleaf", "bamboo", "sugar_cane", "kelp", "seagrass", "sea_pickle",
    "lily_pad", "vine", "glow_lichen", "pink_petals", "spore_blossom",
    "torchflower", "pitcher_plant", "open_eyeblossom", "closed_eyeblossom",
    "brown_mushroom", "red_mushroom", "crimson_fungus", "warped_fungus",
    "crimson_roots", "warped_roots", "nether_sprouts", "weeping_vines",
    "twisting_vines", "chorus_plant", "chorus_flower", "cactus",
    "cocoa_beans", "frogspawn", "turtle_egg", "small_amethyst_bud",
    "medium_amethyst_bud", "large_amethyst_bud", "amethyst_cluster",
    "pointed_dripstone", "sweet_berries", "glow_berries",
}
SEEDS = {
    "wheat_seeds", "beetroot_seeds", "pumpkin_seeds", "melon_seeds",
    "torchflower_seeds", "pitcher_pod",
}

CATEGORY_ORDER = [
    "Entité", "Arme", "Armure", "Outil", "Nourriture", "Potion", "Matériau",
    "Bloc", "Nature", "Redstone", "Décoration", "Transport", "Musique",
    "Spécial", "Œuf",
]


def categorize(name: str, is_entity: bool = False, is_egg: bool = False) -> str:
    if is_entity:
        return "Entité"
    if is_egg:
        return "Œuf"
    if name in FOOD:
        return "Nourriture"
    if name in POTIONS:
        return "Potion"
    if name.startswith("music_disc_") or name in MUSIC:
        return "Musique"
    if name in ARMOR or re.search(r"_(helmet|chestplate|leggings|boots|horse_armor)$", name):
        return "Armure"
    if name in WEAPONS or re.search(r"_(sword|axe)$", name):
        return "Arme"
    if name in TOOLS or re.search(r"_(pickaxe|shovel|hoe)$", name):
        return "Outil"
    if name in REDSTONE:
        return "Redstone"
    if name in TRANSPORT or re.search(r"_(boat|raft|minecart)$", name):
        return "Transport"
    if name in DECORATION or re.search(r"_(banner|bed|candle|sign|painting|item_frame|flower_pot|carpet)$", name):
        return "Décoration"
    if name in NATURE or name in SEEDS or re.search(
        r"_(sapling|leaves|flower|tulip|coral|vines|roots|fungus|seeds|grass|fern|bush|moss|lichen|petals|lily_pad|cactus|bamboo|kelp|sugar_cane|mushroom)$", name
    ):
        return "Nature"
    if name in SPECIAL:
        return "Spécial"
    if name in MATERIALS or re.search(
        r"_(ingot|nugget|scrap|shard|crystal|dust|ball|brick|armor_trim_smithing_template|pottery_sherd)$", name
    ):
        return "Matériau"
    return "Bloc"


def rarity_for_item(name: str, entity_rarity: dict[str, str]) -> str:
    if name.endswith("_spawn_egg"):
        entity = name[: -len("_spawn_egg")]
        return entity_rarity.get(entity, "common")
    if name in OVERRIDES:
        return OVERRIDES[name]
    if name in LEGENDARY_ITEMS:
        return "legendary"
    if name in ULTRA_ITEMS:
        return "ultra"
    if name in SUPER_ITEMS:
        return "super"
    if name in RARE_ITEMS:
        return "rare"
    if name in UNCOMMON_ITEMS:
        return "uncommon"
    if name in FOOD:
        if name == "enchanted_golden_apple":
            return "legendary"
        if name in {"golden_apple", "golden_carrot"}:
            return "rare" if name == "golden_apple" else "uncommon"
        return "common"
    if name in POTIONS:
        return "rare" if name in {"splash_potion", "lingering_potion"} else "uncommon"
    if name.startswith("music_disc_"):
        return "super"
    if name in SEEDS or name in NATURE:
        return "common"
    if "netherite" in name:
        return "legendary"
    if "diamond" in name:
        return "super"
    if "emerald" in name:
        return "rare"
    if "gold" in name:
        return "uncommon"
    if "iron" in name:
        return "uncommon"
    if "redstone" in name or "lapis" in name or "quartz" in name:
        return "uncommon"
    if "amethyst" in name:
        return "uncommon"
    if "copper" in name:
        return "uncommon" if "bulb" in name else "common"
    if "coal" in name:
        return "common"
    if name.startswith("raw_"):
        return "uncommon" if name in {"raw_iron", "raw_gold"} else "common"
    if name.endswith("_ore"):
        return "uncommon"
    if name.endswith("_block"):
        return "uncommon" if name in {"redstone_block", "lapis_block", "amethyst_block"} else "common"
    if re.search(r"_(ingot|nugget)$", name):
        return "uncommon"
    if name.endswith("_dust"):
        return "uncommon"
    if name.endswith("_shard"):
        return "uncommon"
    if name.endswith("_crystal"):
        return "uncommon"
    if name.endswith("_scrap"):
        return "super"
    if name.endswith("_head") or name.endswith("_skull"):
        return "rare"
    if name.endswith("_spawn_egg"):
        return "common"
    if name.endswith("_boat") or name.endswith("_raft") or name.endswith("minecart"):
        return "uncommon"
    if "bucket" in name:
        return "uncommon"
    if name.endswith("_horse_armor"):
        return "uncommon"
    if name.endswith("_banner_pattern") or name.endswith("_pottery_sherd"):
        return "rare"
    if name.endswith("_armor_trim_smithing_template"):
        return "rare"
    if "shulker_box" in name:
        return "rare"
    if "enchanted" in name:
        return "ultra"
    return "common"


def power_for(name: str, rarity: str) -> int:
    ranges = {
        "common": (5, 25),
        "uncommon": (26, 40),
        "rare": (41, 55),
        "super": (56, 70),
        "ultra": (71, 85),
        "legendary": (86, 100),
    }
    lo, hi = ranges[rarity]
    h = 0
    for ch in name:
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return lo + (h % (hi - lo + 1))


FLAVOR = {
    "Entité": [
        "Une créature emblématique de l'Overworld, du Nether ou de l'End.",
        "Les anciens racontent qu'elle rôde encore dans les profondeurs.",
        "Un être vivant dont la simple apparition change une aventure.",
    ],
    "Arme": [
        "Forgée pour les combats les plus dangereux.",
        "Une arme qui a écrit bien des légendes.",
        "Entre de bonnes mains, elle fait toute la différence.",
    ],
    "Armure": [
        "Une protection précieuse pour les explorateurs audacieux.",
        "Chaque éraflure raconte une bataille survécue.",
        "Porter cette pièce, c'est défier le danger.",
    ],
    "Outil": [
        "Un compagnon indispensable du survivant accompli.",
        "Un outil simple, mais qui ouvre des mondes entiers.",
        "Rien ne remplace un bon outil au bon moment.",
    ],
    "Nourriture": [
        "De quoi reprendre des forces avant de repartir.",
        "Un festin digne d'une pause bien méritée.",
        "Les meilleures aventures commencent par un bon repas.",
    ],
    "Potion": [
        "Un breuvage aux effets mystérieux.",
        "La magie coule dans ce flacon.",
        "À consommer avec précaution.",
    ],
    "Matériau": [
        "Un composant rare qui alimente les plus grands projets.",
        "Brut, mais plein de promesses.",
        "Les artisans les plus habiles savent quoi en faire.",
    ],
    "Bloc": [
        "Un bloc qui a façonné d'innombrables mondes.",
        "La base de toute grande construction.",
        "Posé au bon endroit, il change tout.",
    ],
    "Nature": [
        "Un fragment de vie sauvage à préserver.",
        "La nature reprend toujours ses droits.",
        "Un détail qui rend un monde vivant.",
    ],
    "Redstone": [
        "Un secret de redstone pour les ingénieurs patients.",
        "L'énergie circule, les machines s'éveillent.",
        "Un mécanisme qui récompense la logique.",
    ],
    "Décoration": [
        "Un objet qui transforme une maison en foyer.",
        "Le détail qui fait toute l'ambiance.",
        "Pour les bâtisseurs qui soignent chaque recoin.",
    ],
    "Transport": [
        "Pour parcourir les distances autrement.",
        "Un fidèle compagnon de voyage.",
        "Le chemin sera plus court, ou plus amusant.",
    ],
    "Musique": [
        "Une mélodie qui résonne dans les souvenirs.",
        "Un fragment de musique à collectionner.",
        "Les notes racontent ce que les mots oublient.",
    ],
    "Spécial": [
        "Un artefact dont peu de joueurs connaissent l'existence.",
        "Un objet hors du commun, chargé de mystère.",
        "Les légendes les plus folles commencent ici.",
    ],
    "Œuf": [
        "Un œuf d'apparition, prélude à une rencontre.",
        "Une promesse de créature à venir.",
        "Manipuler cet œuf, c'est inviter le destin.",
    ],
}

RARITY_FLAVOR = {
    "common": "On en trouve partout, mais chaque aventure commence quelque part.",
    "uncommon": "Un objet utile que les survivants expérimentés gardent près d'eux.",
    "rare": "Une trouvaille précieuse qui fait la fierté d'un collectionneur.",
    "super": "Un artefact remarquable, rare même parmi les grands explorateurs.",
    "ultra": "Un trésor quasi mythique, au cœur des plus grandes légendes.",
    "legendary": "Un artefact légendaire. Son nom seul fait trembler les dimensions.",
}


def make_flavor(name: str, category: str, rarity: str) -> str:
    h = sum(ord(c) for c in name)
    base = FLAVOR.get(category, FLAVOR["Bloc"])[h % len(FLAVOR.get(category, FLAVOR["Bloc"]))]
    return f"{base} {RARITY_FLAVOR[rarity]}"


def load_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main() -> None:
    ensure_sources()
    items = load_json(SOURCE / "items.json")
    entities = load_json(SOURCE / "entities.json")
    lang = load_json(SOURCE / "fr_fr.json")

    mobs = [
        e for e in entities
        if e.get("type") in ("mob", "hostile", "passive", "animal", "ambient", "water_creature")
    ]
    mob_names = {e["name"] for e in mobs}
    missing = mob_names - set(ENTITY_RARITY)
    if missing:
        raise SystemExit(f"Rareté de créature manquante : {sorted(missing)}")
    extra = set(ENTITY_RARITY) - mob_names
    if extra:
        raise SystemExit(f"Créature inconnue dans la table : {sorted(extra)}")

    cards = []
    seen = set()

    def french_item_name(name: str, fallback: str) -> str:
        base = lang.get(f"item.minecraft.{name}") or lang.get(f"block.minecraft.{name}") or fallback
        # Les disques et les modèles de forge partagent tous le même nom générique.
        if name.startswith("music_disc_"):
            desc = lang.get(f"item.minecraft.{name}.desc")
            if desc:
                title = desc.split(" - ")[-1]
                return f"Disque · {title}"
        if name.endswith("_smithing_template"):
            detail = lang.get(f"item.minecraft.{name}.new")
            if detail:
                return f"Modèle de forge · {detail}"
        if name.endswith("_banner_pattern"):
            detail = lang.get(f"item.minecraft.{name}.new")
            if detail:
                return detail
        return base

    # Cartes de créatures
    for e in mobs:
        name = e["name"]
        card_id = f"entity:{name}"
        if card_id in seen:
            continue
        seen.add(card_id)
        fr = lang.get(f"entity.minecraft.{name}") or e.get("displayName") or name.replace("_", " ").title()
        rarity = ENTITY_RARITY[name]
        category = "Entité"
        art = f"assets/cards/{name}_spawn_egg.png"
        if not (ROOT / art).exists():
            art = "assets/cards/zombie_spawn_egg.png"
        power = power_for(name, rarity)
        cards.append({
            "id": card_id,
            "name": fr,
            "en": e.get("displayName") or name,
            "kind": "entity",
            "category": category,
            "rarity": rarity,
            "art": art,
            "power": power,
            "hp": power * 10 + (sum(ord(c) for c in name) % 50),
            "atk": max(1, round(power * 0.9)),
            "flavor": make_flavor(name, category, rarity),
            "value": RARITY_VALUE[rarity],
        })

    # Cartes d'items (y compris les œufs d'apparition)
    for item in items:
        name = item["name"]
        card_id = f"item:{name}"
        if card_id in seen:
            continue
        seen.add(card_id)
        is_egg = name.endswith("_spawn_egg")
        fr = french_item_name(name, item.get("displayName") or name.replace("_", " ").title())
        rarity = rarity_for_item(name, ENTITY_RARITY)
        category = categorize(name, is_egg=is_egg)
        if name == "air":
            art = "assets/cards/air.svg"
        else:
            art = f"assets/cards/{name}.png"
        if not (ROOT / art).exists():
            art = "assets/cards/stone.png"
        power = power_for(name, rarity)
        cards.append({
            "id": card_id,
            "name": fr,
            "en": item.get("displayName") or name,
            "kind": "egg" if is_egg else "item",
            "category": category,
            "rarity": rarity,
            "art": art,
            "power": power,
            "hp": power * 10 + (sum(ord(c) for c in name) % 50),
            "atk": max(1, round(power * 0.9)),
            "flavor": make_flavor(name, category, rarity),
            "value": RARITY_VALUE[rarity],
        })

    # Numérotation : légendaires d'abord, puis par catégorie et nom
    rarity_rank = {r: i for i, r in enumerate(reversed(RARITIES))}
    category_rank = {c: i for i, c in enumerate(CATEGORY_ORDER)}
    cards.sort(key=lambda c: (
        rarity_rank[c["rarity"]],
        category_rank.get(c["category"], 99),
        c["name"].lower(),
    ))
    for i, card in enumerate(cards, 1):
        card["number"] = i
        card["set"] = "Série 1 · Overworld"

    data = {
        "version": VERSION,
        "set": "Série 1 · Overworld",
        "total": len(cards),
        "rarities": [
            {
                "id": r,
                "label": RARITY_FR[r],
                "value": RARITY_VALUE[r],
            }
            for r in RARITIES
        ],
        "cards": cards,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* Généré automatiquement par tools/build_cards.py — ne pas éditer à la main. */\n")
        f.write("window.MINECARD_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")

    from collections import Counter
    counts = Counter(c["rarity"] for c in cards)
    print(f"{len(cards)} cartes générées dans {OUT}")
    for r in RARITIES:
        print(f"  {RARITY_FR[r]:14s} {counts[r]:4d}  ({counts[r] / len(cards) * 100:5.1f}%)")
    print("Répartition par catégorie :")
    for cat, n in Counter(c["category"] for c in cards).most_common():
        print(f"  {cat:12s} {n:4d}")


if __name__ == "__main__":
    main()
