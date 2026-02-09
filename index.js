const { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, ActivityType } = require('discord.js');
const fs = require('fs');
const config = require('./config.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

// Veritabanı (JSON)
const DB_FILE = './database.json';
let db = {};
if (fs.existsSync(DB_FILE)) {
    try {
        db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {
        db = {};
    }
} else {
    fs.writeFileSync(DB_FILE, JSON.stringify({}));
}

function saveDB() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

const activeChannels = new Map();

client.once('clientReady', () => { 
    console.log(`✅ ${client.user.tag} HAZIR!`);
    
    client.user.setPresence({
        activities: [{ name: 'Power by myrux', type: ActivityType.Playing }],
        status: 'dnd',
    });
});

// --- 1. KURULUM KOMUTU (!panelkur) ---
client.on('messageCreate', async (message) => {
    if (message.content === `${config.prefix}panelkur`) {
        if (message.author.id !== config.ownerId) return;
        const guild = message.guild;
        
        const category = await guild.channels.create({ name: 'Secret Room', type: ChannelType.GuildCategory });
        const voiceChannel = await guild.channels.create({ name: 'Tıkla oda oluştur', type: ChannelType.GuildVoice, parent: category.id });
        const textChannel = await guild.channels.create({
            name: 'özel-oda',
            type: ChannelType.GuildText,
            parent: category.id,
            permissionOverwrites: [{ id: guild.id, deny: [PermissionFlagsBits.SendMessages] }]
        });
        const embed = new EmbedBuilder()
            .setColor('#2b2d31') 
            .setTitle('Sesli Kanal Kontrol Paneli')
            .setDescription(`
**Aşağıdaki arayüzden odanızı yönetebilirsiniz.**

**Oda Kontrolleri**
Odayı kilitlemek, isim değiştirmek veya limit koymak için butonları kullanın.

**Kullanıcı Yönetimi**
Arkadaşlarınızı eklemek veya atmak için kişi butonlarını kullanın.
            `)
            .setImage('https://dummyimage.com/600x1/2b2d31/2b2d31.png'); // Hizalama çizgisi (Hile)

        // BUTONLAR (Gri yaparak arka planla birleştiriyoruz)
        // 1. Satır
        const row1 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('lock').setLabel('Kilitle/Aç').setEmoji('🔒').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('limit').setLabel('Limit').setEmoji('🔢').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('rename').setLabel('İsim Değiştir').setEmoji('✏️').setStyle(ButtonStyle.Secondary)
        );

        // 2. Satır
        const row2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('user_add').setLabel('Kullanıcı Ekle').setEmoji('👤').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('user_kick').setLabel('Kullanıcı At').setEmoji('🚫').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('owner').setLabel('Sahiplik').setEmoji('👑').setStyle(ButtonStyle.Secondary)
        );

        await textChannel.send({ embeds: [embed], components: [row1, row2] });

        db[guild.id] = { category: category.id, generator: voiceChannel.id };
        saveDB();
        message.reply(`✅ Panel kuruldu. Butonlar aktif.`);
    }
});
//👤🚫


//🔢

// --- 2. ODA OLUŞTURMA ---
client.on('voiceStateUpdate', async (oldState, newState) => {
    const settings = db[newState.guild.id];
    if (!settings) return;

    if (newState.channelId === settings.generator) {
        const user = newState.member;
        const newChannel = await newState.guild.channels.create({
            name: `Special Room`,
            type: ChannelType.GuildVoice,
            parent: settings.category,
            permissionOverwrites: [
                { id: user.id, allow: [PermissionFlagsBits.Connect, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.ManageChannels] },
                { id: newState.guild.id, allow: [PermissionFlagsBits.Connect] }
            ]
        });
        activeChannels.set(newChannel.id, user.id);
        await user.voice.setChannel(newChannel);
    }

    if (oldState.channel && oldState.channel.parentId === settings.category && oldState.channel.id !== settings.generator) {
        if (oldState.channel.members.size === 0) {
            activeChannels.delete(oldState.channel.id);
            await oldState.channel.delete().catch(() => {});
        }
    }
});

// --- 3. BUTONLAR ---
client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton() && !interaction.isModalSubmit() && !interaction.isUserSelectMenu()) return;

    const voiceChannel = interaction.member.voice.channel;
    if (!voiceChannel) return interaction.reply({ content: '❌ Önce sesli odaya gir!', ephemeral: true });

    const ownerId = activeChannels.get(voiceChannel.id);
    const isOwner = ownerId === interaction.user.id || voiceChannel.permissionsFor(interaction.user).has(PermissionFlagsBits.ManageChannels);
    
    if (!isOwner) return interaction.reply({ content: '🚫 Bu odayı sadece sahibi yönetebilir.', ephemeral: true });

    // BOOSTER KONTROLÜ
    if (interaction.customId === 'rename') {
        if (!interaction.member.premiumSince) {
            return interaction.reply({ content: '💎 **Bu özellik sadece sunucuya Boost basanlar içindir!**', ephemeral: true });
        }
        const modal = new ModalBuilder().setCustomId('modal_rename').setTitle('Oda İsmini Değiştir');
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name_input').setLabel("Yeni İsim").setStyle(TextInputStyle.Short)));
        await interaction.showModal(modal);
        return; 
    }

    if (interaction.customId === 'user_add') {
        const row = new ActionRowBuilder().addComponents(
            new UserSelectMenuBuilder().setCustomId('select_add').setPlaceholder('Kimi ekleyeceksin?').setMaxValues(1)
        );
        await interaction.reply({ content: 'Kimi eklemek istiyorsun?', components: [row], ephemeral: true });
    }

    if (interaction.customId === 'user_kick') {
        const row = new ActionRowBuilder().addComponents(
            new UserSelectMenuBuilder().setCustomId('select_kick').setPlaceholder('Kimi şutlayacaksın?').setMaxValues(1)
        );
        await interaction.reply({ content: 'Kimi atmak istiyorsun?', components: [row], ephemeral: true });
    }

    if (interaction.customId === 'limit') {
        const modal = new ModalBuilder().setCustomId('modal_limit').setTitle('Limit Ayarla');
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('limit_input').setLabel("Sayı (0-99)").setStyle(TextInputStyle.Short)));
        await interaction.showModal(modal);
    }

    if (interaction.customId === 'lock') {
        const everyone = interaction.guild.roles.everyone;
        const isLocked = !voiceChannel.permissionsFor(everyone).has(PermissionFlagsBits.Connect);
        await voiceChannel.permissionOverwrites.edit(everyone, { Connect: isLocked });
        interaction.reply({ content: `🔒 Oda durumu: **${isLocked ? '🔓 AÇIK' : '🔒 KİLİTLİ'}**`, ephemeral: true });
    }
    
    if (interaction.customId === 'owner') {
        const row = new ActionRowBuilder().addComponents(
             new UserSelectMenuBuilder().setCustomId('select_owner').setPlaceholder('Yeni sahip kim?').setMaxValues(1)
        );
        await interaction.reply({ content: 'Tacını kime devrediyorsun?', components: [row], ephemeral: true });
    }
});

client.on('interactionCreate', async (interaction) => {
    if (!interaction.isModalSubmit() && !interaction.isUserSelectMenu()) return;
    const voiceChannel = interaction.member.voice.channel;
    if (!voiceChannel) return;

    if (interaction.customId === 'modal_rename') {
        const name = interaction.fields.getTextInputValue('name_input');
        await voiceChannel.setName(name);
        interaction.reply({ content: `✅ Oda ismi **${name}** olarak değiştirildi!`, ephemeral: true });
    }

    if (interaction.customId === 'modal_limit') {
        const limit = parseInt(interaction.fields.getTextInputValue('limit_input'));
        if (isNaN(limit) || limit < 0 || limit > 99) return interaction.reply({ content: '0-99 arası sayı gir!', ephemeral: true });
        await voiceChannel.setUserLimit(limit);
        interaction.reply({ content: `✅ Limit **${limit}** yapıldı.`, ephemeral: true });
    }

    if (interaction.customId === 'select_add') {
        const userId = interaction.values[0];
        await voiceChannel.permissionOverwrites.edit(userId, { Connect: true });
        interaction.reply({ content: `<@${userId}> odaya eklendi!`, ephemeral: true });
    }

    if (interaction.customId === 'select_kick') {
        const userId = interaction.values[0];
        const member = await interaction.guild.members.fetch(userId);
        if (member.voice.channelId === voiceChannel.id) await member.voice.disconnect();
        await voiceChannel.permissionOverwrites.edit(userId, { Connect: false });
        interaction.reply({ content: `<@${userId}> odadan atıldı!`, ephemeral: true });
    }

    if (interaction.customId === 'select_owner') {
        const newOwnerId = interaction.values[0];
        activeChannels.set(voiceChannel.id, newOwnerId);
        interaction.reply({ content: `👑 Yeni kral <@${newOwnerId}>!`, ephemeral: true });
    }
});

client.login(config.token);