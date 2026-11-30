package com.voxroyale.nativeapp

data class RoomSettings(
    val maxMics: Int = 8,
    val musicEnabled: Boolean = true,
    val fixedGiftBarEnabled: Boolean = true,
    val luxuryBarEnabled: Boolean = true,
    val luckyBarEnabled: Boolean = true,
    val luckyWinPercent: Int = 30,
    val waveSize: Int = 60,
    val entrySize: Int = 100,
    val frameSize: Int = 100,
    val allowSelfGift: Boolean = true
)

data class GiftBarConfig(
    val id: String,
    val title: String,
    val assetKey: String,
    val order: Int,
    val winPercent: Int? = null,
    val transparentColor: String? = null
)

data class AssetPresentation(
    val assetKey: String,
    val displayName: String,
    val animationSpeed: Int = 100,
    val scale: Int = 100,
    val overlayName: Boolean = false,
    val overlayPositionX: Int = 50,
    val overlayPositionY: Int = 50
)

data class VipEntitlement(
    val level: Int,
    val enabled: Boolean,
    val frame: Boolean = false,
    val entryEffect: Boolean = false,
    val coloredName: Boolean = false,
    val specialSeat: Boolean = false,
    val extraMics: Int = 0
)

data class AdminPermissionGroup(
    val key: String,
    val title: String,
    val permissions: Set<String>
)
