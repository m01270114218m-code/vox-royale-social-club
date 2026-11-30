package com.voxroyale.nativeapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

private val Ink = Color(0xFF10172A)
private val Panel = Color(0xFF1B2540)
private val Gold = Color(0xFFE9B85B)
private val Muted = Color(0xFF9BA8C2)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { VoxRoyaleApp() }
    }
}

@Composable
private fun VoxRoyaleApp() {
    var selected by remember { mutableStateOf(0) }
    var roomSettings by remember { mutableStateOf(RoomSettings()) }
    var showRoomSettings by remember { mutableStateOf(false) }
    var miniRoom by remember { mutableStateOf(false) }

    MaterialTheme(colorScheme = darkColorScheme(primary = Gold, background = Ink, surface = Panel)) {
        Scaffold(
            containerColor = Ink,
            bottomBar = {
                NavigationBar(containerColor = Panel) {
                    listOf(
                        "الرئيسية" to Icons.Default.Home,
                        "الغرف" to Icons.Default.Mic,
                        "الألعاب" to Icons.Default.SportsEsports,
                        "الرسائل" to Icons.Default.Chat,
                        "حسابي" to Icons.Default.Person
                    ).forEachIndexed { index, item ->
                        NavigationBarItem(
                            selected = selected == index,
                            onClick = { selected = index },
                            icon = { Icon(item.second, item.first) },
                            label = { Text(item.first, fontSize = 10.sp) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = Gold, selectedTextColor = Gold,
                                indicatorColor = Color(0xFF35415D),
                                unselectedIconColor = Muted, unselectedTextColor = Muted
                            )
                        )
                    }
                }
            }
        ) { padding ->
            when (selected) {
                0 -> HomeScreen(Modifier.padding(padding), onRoom = { selected = 1 })
                1 -> RoomScreen(
                    Modifier.padding(padding), roomSettings,
                    onSettings = { showRoomSettings = true },
                    onMini = { miniRoom = !miniRoom }
                )
                else -> EmptySection(
                    listOf("الألعاب", "الرسائل", "حسابي")[selected - 2],
                    "هذه الوحدة جاهزة لاستقبال خدمات التطبيق الحقيقية.",
                    Modifier.padding(padding)
                )
            }
        }
        if (showRoomSettings) RoomSettingsSheet(roomSettings, { roomSettings = it }) { showRoomSettings = false }
        if (miniRoom) MiniRoomBubble { miniRoom = false }
    }
}

@Composable
private fun HomeScreen(modifier: Modifier = Modifier, onRoom: () -> Unit) {
    LazyColumn(modifier.fillMaxSize().padding(18.dp)) {
        item {
            Text("VOX ROYALE", color = Gold, fontSize = 24.sp, fontWeight = FontWeight.Black)
            Text("مجتمعك الصوتي", color = Muted, fontSize = 12.sp)
            Spacer(Modifier.height(20.dp))
        }
        item {
            Surface(color = Panel, shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp)) {
                    Text("الغرف الصوتية", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                    Text("تحكم في الميكات والهدايا والموسيقى والأصول من داخل الغرفة.", color = Muted, fontSize = 13.sp)
                    Spacer(Modifier.height(14.dp))
                    Button(onClick = onRoom, colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Ink)) {
                        Icon(Icons.Default.Mic, null)
                        Spacer(Modifier.width(8.dp))
                        Text("فتح غرفة")
                    }
                }
            }
        }
    }
}

@Composable
private fun RoomScreen(
    modifier: Modifier,
    settings: RoomSettings,
    onSettings: () -> Unit,
    onMini: () -> Unit
) {
    var music by remember(settings.musicEnabled) { mutableStateOf(settings.musicEnabled) }
    Column(modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("غرفة VOX", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text("\${settings.maxMics} ميك متاح • الموسيقى \${if (music) "فعالة" else "متوقفة"}", color = Muted, fontSize = 12.sp)
            }
            IconButton(onClick = onMini) { Icon(Icons.Default.PictureInPictureAlt, "تصغير", tint = Gold) }
            IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, "إعدادات الغرفة", tint = Color.White) }
        }
        MicGrid(settings.maxMics)
        Spacer(Modifier.height(10.dp))
        GiftBars(settings)
        Spacer(Modifier.height(8.dp))
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.MusicNote, null, tint = Gold)
            Text(" الموسيقى داخل الغرفة", color = Color.White, modifier = Modifier.weight(1f))
            Switch(checked = music, onCheckedChange = { music = it })
        }
        Text("كتم مستخدم لا يوقف موسيقى الغرفة؛ الصوت الموسيقي مسار مستقل.", color = Muted, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 16.dp))
    }
}

@Composable
private fun MicGrid(maxMics: Int) {
    Column(Modifier.padding(horizontal = 12.dp)) {
        Text("المقاعد والميكات", color = Color.White, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            repeat(minOf(maxMics, 10)) { MicSeat(it + 1) }
        }
        if (maxMics > 10) {
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(maxMics - 10) { MicSeat(it + 11) }
            }
        }
    }
}

@Composable
private fun MicSeat(number: Int) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(42.dp).background(Panel, CircleShape), Alignment.Center) {
            Icon(Icons.Default.MicNone, null, tint = Gold)
        }
        Text("$number", color = Muted, fontSize = 9.sp)
    }
}

@Composable
private fun GiftBars(settings: RoomSettings) {
    Column(Modifier.padding(horizontal = 12.dp)) {
        Text("أشرطة الهدايا", color = Color.White, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(7.dp))
        if (settings.fixedGiftBarEnabled) GiftBar("الهدايا الثابتة", "يظهر في الفاخرة", Icons.Default.CardGiftcard)
        if (settings.luxuryBarEnabled) GiftBar("الفاخرة", "يظهر في شريط الحظ", Icons.Default.AutoAwesome)
        if (settings.luckyBarEnabled) GiftBar("الحظ • \${settings.luckyWinPercent}%", "نسبة المكسب قابلة للتعديل من الإدارة", Icons.Default.Casino)
        Text("إرسال هدية للنفس: \${if (settings.allowSelfGift) "مسموح" else "مغلق"}", color = Muted, fontSize = 11.sp)
    }
}

@Composable
private fun GiftBar(title: String, subtitle: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Surface(color = Panel, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).background(Color(0xFF303D5C), CircleShape), Alignment.Center) {
                Icon(icon, null, tint = Gold)
            }
            Spacer(Modifier.width(10.dp))
            Column {
                Text(title, color = Color.White, fontWeight = FontWeight.SemiBold)
                Text(subtitle, color = Muted, fontSize = 10.sp)
            }
        }
    }
}

@Composable
private fun RoomSettingsSheet(
    settings: RoomSettings,
    onChange: (RoomSettings) -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Ink) {
        LazyColumn(Modifier.padding(horizontal = 18.dp)) {
            item {
                Text("إعدادات الغرفة", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                Text("الحد الأقصى للميكات 20، مع إعدادات مستقلة للهدايا والأصول.", color = Muted, fontSize = 12.sp)
                Spacer(Modifier.height(12.dp))
            }
            item { SettingSlider("عدد الميكات: \${settings.maxMics}", settings.maxMics.toFloat(), 1f, 20f) { onChange(settings.copy(maxMics = it.roundToInt().coerceIn(1, 20))) } }
            item { SettingSlider("نسبة مكسب الحظ: \${settings.luckyWinPercent}%", settings.luckyWinPercent.toFloat(), 0f, 100f) { onChange(settings.copy(luckyWinPercent = it.roundToInt())) } }
            item { SettingSlider("حجم موجة الصوت: \${settings.waveSize}%", settings.waveSize.toFloat(), 20f, 150f) { onChange(settings.copy(waveSize = it.roundToInt())) } }
            item { SettingSlider("حجم الإطار: \${settings.frameSize}%", settings.frameSize.toFloat(), 50f, 200f) { onChange(settings.copy(frameSize = it.roundToInt())) } }
            item { SettingSlider("حجم الدخولية: \${settings.entrySize}%", settings.entrySize.toFloat(), 50f, 200f) { onChange(settings.copy(entrySize = it.roundToInt())) } }
            item { ToggleRow("الهدايا الثابتة → الفاخرة", settings.fixedGiftBarEnabled) { onChange(settings.copy(fixedGiftBarEnabled = it)) } }
            item { ToggleRow("الفاخرة → الحظ", settings.luxuryBarEnabled) { onChange(settings.copy(luxuryBarEnabled = it)) } }
            item { ToggleRow("شريط الحظ", settings.luckyBarEnabled) { onChange(settings.copy(luckyBarEnabled = it)) } }
            item { ToggleRow("السماح بإرسال هدية للنفس", settings.allowSelfGift) { onChange(settings.copy(allowSelfGift = it)) } }
            item {
                Spacer(Modifier.height(8.dp))
                Text("مركز الأصول", color = Gold, fontWeight = FontWeight.Bold)
                Text("دعم دفعي لأكثر من 10 أصول، إزالة لون محدد وجعل الباقي شفافًا، السرعة والحركة والاسم المزخرف ومكانه.", color = Muted, fontSize = 11.sp)
                Button(onClick = {}, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Default.Collections, null); Spacer(Modifier.width(6.dp)); Text("فتح مركز الأصول") }
            }
            item {
                Text("VIP وصلاحيات الإدارة", color = Gold, fontWeight = FontWeight.Bold)
                Text("VIP1 وما فوق يمنح المزايا المرتبطة به، والإدارة تدعم أقسامًا وصلاحيات محددة مع منع إزالة صلاحية مُعيّنة سابقًا.", color = Muted, fontSize = 11.sp)
                Button(onClick = {}, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Default.AdminPanelSettings, null); Spacer(Modifier.width(6.dp)); Text("فتح مركز الإدارة") }
            }
            item {
                Spacer(Modifier.height(14.dp))
                Button(onClick = onDismiss, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Ink)) { Text("حفظ إعدادات الغرفة") }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun SettingSlider(title: String, value: Float, min: Float, max: Float, onValue: (Float) -> Unit) {
    Text(title, color = Color.White, fontSize = 13.sp)
    Slider(value = value, onValueChange = onValue, valueRange = min..max)
}

@Composable
private fun ToggleRow(title: String, checked: Boolean, onChecked: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, color = Color.White, modifier = Modifier.weight(1f), fontSize = 13.sp)
        Switch(checked = checked, onCheckedChange = onChecked)
    }
}

@Composable
private fun MiniRoomBubble(onClose: () -> Unit) {
    var offsetX by remember { mutableFloatStateOf(0f) }
    var offsetY by remember { mutableFloatStateOf(0f) }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopEnd) {
        Surface(
            color = Panel, shape = RoundedCornerShape(28.dp), shadowElevation = 10.dp,
            modifier = Modifier
                .offset { IntOffset(offsetX.roundToInt(), offsetY.roundToInt()) }
                .padding(18.dp)
                .size(width = 160.dp, height = 58.dp)
                .pointerInput(Unit) {
                    detectDragGestures { _, drag -> offsetX += drag.x; offsetY += drag.y }
                }
        ) {
            Row(Modifier.padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(38.dp).background(Gold, CircleShape), Alignment.Center) { Icon(Icons.Default.Mic, null, tint = Ink) }
                Spacer(Modifier.width(7.dp))
                Column(Modifier.weight(1f)) {
                    Text("الغرفة", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Text("صوت + موسيقى", color = Muted, fontSize = 9.sp)
                }
                IconButton(onClick = onClose) { Icon(Icons.Default.Close, null, tint = Color.White) }
            }
        }
    }
}

@Composable
private fun EmptySection(title: String, description: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxSize().padding(22.dp)) {
        Text(title, color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(14.dp))
        Surface(color = Panel, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Text(description, color = Muted, modifier = Modifier.padding(18.dp), fontSize = 12.sp)
        }
    }
}
