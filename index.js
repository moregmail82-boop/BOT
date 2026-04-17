const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField, ChannelType } = require('discord.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.GuildMembers
    ]
});

// ====================== CONFIG ======================
// Use environment variables (safer than hardcoding)
const TOKEN = process.env.TOKEN;
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;
const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID;
const TICKET_CATEGORY_ID = process.env.TICKET_CATEGORY_ID || null; // optional
const PRIMARY_COLOR = '#420000'; // dark red

if (!TOKEN) {
    console.error("❌ TOKEN environment variable is missing!");
    process.exit(1);
}

let applicationState = new Map();

const questions = {
    'Media': [
        "What is your experience with GFX / media?",
        "Portfolio / examples link?",
        "How many hours per week can you commit?"
    ],
    'Artist': [
        "What is your art style / specialty?",
        "Portfolio link?",
        "Previous commissions or server work?"
    ],
    'Partner Manager': [
        "Do you have partnership experience?",
        "Which servers have you worked with before?",
        "How would you bring value to Redline Studios?"
    ]
};

client.once('ready', async () => {
    console.log(`✅ Redline Studios Bot is online → ${client.user.tag}`);

    // Register slash command
    const data = [{
        name: 'setup-ticket',
        description: 'Post the official Redline ticket panel'
    }];

    await client.application.commands.set(data).catch(console.error);
    console.log('✅ Slash command /setup-ticket registered');
});

client.on('interactionCreate', async interaction => {
    if (!interaction.guild) return;

    // Setup Ticket Panel
    if (interaction.isCommand() && interaction.commandName === 'setup-ticket') {
        const embed = new EmbedBuilder()
            .setColor(PRIMARY_COLOR)
            .setTitle('Redline Studios Tickets')
            .setDescription('**Choose a service below**\nAll tickets are private and answered quickly.')
            .setFooter({ text: 'Redline Studios • Ticket System' });

        const row = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId('ticket_type')
                .setPlaceholder('Select ticket type')
                .addOptions([
                    { label: 'Purchase', value: 'Purchase', emoji: '💰' },
                    { label: 'Media / Artist', value: 'Media/Artist', emoji: '🎨' },
                    { label: 'Partnerships', value: 'Partnerships', emoji: '🤝' },
                    { label: 'Support', value: 'Support', emoji: '❔' },
                    { label: 'Apply for Staff', value: 'Apply for Staff', emoji: '📝' }
                ])
        );

        await interaction.reply({ embeds: [embed], components: [row] });
        return;
    }

    // Ticket Creation
    if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_type') {
        const type = interaction.values[0];
        const member = interaction.member;

        await interaction.reply({ content: '✅ Creating your private ticket...', ephemeral: true });

        // Log the ticket
        const logChannel = client.channels.cache.get(LOG_CHANNEL_ID);
        if (logChannel) {
            logChannel.send({
                embeds: [new EmbedBuilder()
                    .setColor(PRIMARY_COLOR)
                    .setDescription(`**New Ticket**\n**User:** ${member.user.tag} (${member.id})\n**Type:** ${type}\n**Time:** <t:${Math.floor(Date.now()/1000)}:R>`)
                ]
            });
        }

        try {
            const ticketChannel = await interaction.guild.channels.create({
                name: `ticket-${member.user.username}-${type.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
                type: ChannelType.GuildText,
                parent: TICKET_CATEGORY_ID,
                permissionOverwrites: [
                    { id: interaction.guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
                    { id: member.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
                    { id: STAFF_ROLE_ID, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }
                ]
            });

            const welcome = new EmbedBuilder()
                .setColor(PRIMARY_COLOR)
                .setTitle(`✅ Ticket Created • ${type}`)
                .setDescription(`Hello ${member}!\nStaff will reply shortly. Please describe your request in detail.`)
                .setFooter({ text: 'Redline Studios' });

            const closeRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('close_ticket')
                    .setLabel('Close Ticket')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('🔒')
            );

            await ticketChannel.send({ content: `${member}`, embeds: [welcome], components: [closeRow] });

            // Staff Application Flow
            if (type === 'Apply for Staff') {
                const subRow = new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('staff_role')
                        .setPlaceholder('Select role you are applying for')
                        .addOptions([
                            { label: 'Media', value: 'Media', emoji: '📹' },
                            { label: 'Artist', value: 'Artist', emoji: '🎨' },
                            { label: 'Partner Manager', value: 'Partner Manager', emoji: '🤝' }
                        ])
                );
                await ticketChannel.send({ content: '**Please select the role you want to apply for:**', components: [subRow] });
            }
        } catch (error) {
            console.error('Ticket creation error:', error);
            await interaction.followUp({ content: '❌ Failed to create ticket. Please contact staff.', ephemeral: true });
        }
    }

    // Staff Role Selection → Start DM Questions
    if (interaction.isStringSelectMenu() && interaction.customId === 'staff_role') {
        const role = interaction.values[0];
        await interaction.reply({ content: `📨 Application for **${role}** started. Check your DMs!`, ephemeral: true });

        const user = interaction.user;
        applicationState.set(user.id, { step: 0, answers: [], role });

        try {
            await user.send(`**Redline Studios Staff Application — ${role}**\n\n**Question 1:** ${questions[role][0]}\n\nReply with your answer.`);
        } catch (err) {
            await interaction.followUp({ content: '❌ I could not send you a DM. Please enable DMs from server members.', ephemeral: true });
        }
    }

    // Close Ticket Button
    if (interaction.isButton() && interaction.customId === 'close_ticket') {
        await interaction.reply({ content: '🔒 Closing ticket in 5 seconds...', ephemeral: true });
        setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
    }
});

// DM Handler for Staff Applications
client.on('messageCreate', async message => {
    if (message.channel.type !== 1) return; // DMs only

    const state = applicationState.get(message.author.id);
    if (!state) return;

    state.answers.push(message.content);
    state.step++;

    if (state.step < questions[state.role].length) {
        message.author.send(`**Question ${state.step + 1}:** ${questions[state.role][state.step]}`);
    } else {
        // Application finished
        const logChannel = client.channels.cache.get(LOG_CHANNEL_ID);
        if (logChannel) {
            const embed = new EmbedBuilder()
                .setColor(PRIMARY_COLOR)
                .setTitle(`📋 Staff Application — ${state.role}`)
                .setDescription(state.answers.map((ans, i) => `**Q${i+1}**: ${ans}`).join('\n\n'))
                .setFooter({ text: `Submitted by ${message.author.tag}` });

            logChannel.send({ embeds: [embed] });
        }

        message.author.send('✅ Thank you! Your application has been received and will be reviewed soon.');
        applicationState.delete(message.author.id);
    }
});

client.login(TOKEN);
