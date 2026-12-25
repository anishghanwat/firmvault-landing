(() => {
  const roots = document.querySelectorAll('[data-fv-demo]');
  const tagOptions = ['GST Return', 'Sales Register', 'Bank Statement', 'Audit Report', 'KYC', 'Agreement', 'Notice'];
  const SAMPLE_NAME = 'Sharma_GST_Sep.pdf';
  const ICONS = {
    reply: '<path d="M10 5 3 11l7 6v-4c6 0 9 2 11 6 0-6-4-10-11-10Z"/>',
    link: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 15l6-6M10 9h5v5"/>',
  };

  function initialize(root) {
    const section = root.closest('.chat-workflow');
    const feed = root.querySelector('[data-fv-feed]');
    const chips = root.querySelector('[data-fv-chips]');
    const messageInput = root.querySelector('[data-fv-message]');
    const fileInput = root.querySelector('[data-fv-file]');
    const attachButton = root.querySelector('[data-fv-attach]');
    const stagedStrip = root.querySelector('[data-fv-staged]');
    const sheet = root.querySelector('[data-fv-sheet]');
    const sheetPanel = root.querySelector('.fv-sheet-panel');
    const tagsContainer = root.querySelector('[data-fv-tags]');
    const timerHandles = new Set();
    const state = {
      step: 'start',
      messages: [],
      busy: false,
      stagedFile: null,
      sentFile: null,
      meta: null,
      sheetOpen: false,
      leadPhone: '',
      leadDone: false,
    };
    let messageCounter = 0;
    let runId = 0;
    let sentUrl = null;
    let activeLinkMessageId = null;
    let lastStage = null;
    let selectedTags = [];
    let startedAt = 0;
    let disposed = false;

    function sizeLabel(bytes) {
      if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    function timeLabel() {
      return new Date()
        .toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
        .toUpperCase();
    }

    function createElement(tag, className, text) {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    }

    function addIcon(element, name) {
      element.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`);
    }

    function currentStage() {
      if (state.step === 'start' || state.step === 'await_file') return 'forward';
      if (state.step === 'choice' || state.step === 'link') return 'file';
      if (state.step === 'filed') return 'organise';
      return 'retrieve';
    }

    function updateStage() {
      const stage = currentStage();
      if (lastStage !== stage) {
        lastStage = stage;
        root.dataset.stage = stage;
      }
      const order = ['forward', 'file', 'organise', 'retrieve'];
      const now = state.step === 'done' ? order.length : order.indexOf(stage);
      const mark = (item, index) => {
        item.classList.toggle('is-done', index < now);
        if (index === now) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      };
      root.querySelectorAll('[data-fv-stage]').forEach(mark);
      section?.querySelectorAll('[data-chat-chapter]').forEach(mark);
      const finish = section?.querySelector('[data-fv-finish]');
      if (finish) finish.hidden = state.step !== 'done';
    }

    // A small picture of the sample return, as WhatsApp shows above a PDF.
    function makePreview() {
      const preview = createElement('span', 'fv-prev');
      preview.setAttribute('aria-hidden', 'true');
      preview.append(createElement('b', '', 'GST return'), createElement('span', '', 'Sharma Traders · September 2026'), createElement('i'), createElement('i'), createElement('i'));
      return preview;
    }

    function makeFileCard(file) {
      const card = createElement(file.href ? 'a' : 'div', 'fv-file');
      if (file.href) {
        card.href = file.href;
        card.download = file.name;
        card.title = 'Download';
      }
      card.append(createElement('span', 'fv-file-icon', 'PDF'));
      const details = createElement('span');
      details.append(
        createElement('strong', 'fv-file-name', file.name),
        createElement('small', 'fv-file-size', `${file.sizeLabel} · pdf`),
      );
      card.append(details);
      if (file.name === SAMPLE_NAME) {
        const holder = document.createDocumentFragment();
        holder.append(makePreview(), card);
        return holder;
      }
      return card;
    }

    function makeMessage(message) {
      const bubble = createElement(
        'div',
        `fv-message is-${message.side}`,
      );
      bubble.dataset.messageId = message.id;

      if (message.quote) {
        const quote = createElement('div', 'fv-quote');
        quote.append(
          createElement('strong', '', message.quote.title),
          createElement('span', '', message.quote.text),
        );
        bubble.append(quote);
      }
      if (message.file) bubble.append(makeFileCard(message.file));
      if (message.text) bubble.append(createElement('div', 'fv-text', message.text));

      const footer = createElement('div', 'fv-time', message.time);
      if (message.side === 'out') {
        const ticks = createElement('i', 'fv-ticks');
        ticks.innerHTML = '<svg viewBox="0 0 16 11" aria-hidden="true"><path d="m1 6 3 3.5L10.5 1.5M7.5 9l.5.5L15 1.5"/></svg>';
        ticks.setAttribute('role', 'img');
        ticks.setAttribute('aria-label', 'Delivered');
        footer.append(ticks);
      }
      bubble.append(footer);

      if (message.buttons) {
        const buttonList = createElement('div', 'fv-message-buttons');
        message.buttons.forEach((item) => {
          const button = createElement('button', '', item.label);
          button.type = 'button';
          addIcon(button, item.id === 'link' ? 'link' : 'reply');
          button.dataset.buttonId = item.id;
          button.disabled = state.busy || Boolean(message.buttonsUsed);
          buttonList.append(button);
        });
        bubble.append(buttonList);
      }
      return bubble;
    }

    function renderFeed() {
      const fragment = document.createDocumentFragment();
      if (state.step === 'start' && state.messages.length === 0) {
        const offer = createElement('button', 'fv-offer');
        offer.type = 'button';
        offer.dataset.fvSample = '';
        const name = createElement('span', 'fv-offer-name');
        name.append(createElement('span', 'fv-file-icon', 'PDF'), createElement('b', '', SAMPLE_NAME));
        const go = createElement('span', 'fv-offer-go', 'Send this file');
        addIcon(go, 'reply');
        offer.append(makePreview(), name, go);
        fragment.append(
          createElement('div', 'fv-pill', 'Today'),
          createElement('div', 'fv-message is-in', 'Hi, I’m FirmVault. Send me a client’s document and I’ll help you file it, then find it again.'),
          offer,
        );
      } else {
        state.messages.forEach((message) => fragment.append(makeMessage(message)));
      }
      if (state.busy) {
        const typing = createElement('div', 'fv-typing');
        typing.setAttribute('aria-label', 'FirmVault is typing');
        typing.append(
          createElement('span'),
          createElement('span'),
          createElement('span'),
        );
        fragment.append(typing);
      }
      feed.replaceChildren(fragment);
      feed.scrollTop = feed.scrollHeight;
    }

    function sampleChip() {
      const chip = createElement('button', 'fv-chip cv-start-chip', 'Send the sample file');
      chip.type = 'button';
      chip.dataset.fvSample = '';
      return chip;
    }

    // Sends the next message for visitors who would rather tap than type.
    function nextChip(text) {
      const chip = createElement('button', 'fv-chip cv-start-chip', `Send “${text}”`);
      chip.type = 'button';
      chip.dataset.fvChip = text;
      return chip;
    }

    function clientWord() {
      return (state.meta?.client || 'Sharma Traders').split(' ')[0].toLowerCase();
    }

    function renderChips() {
      chips.replaceChildren();
      if (state.busy) return;
      if (state.step === 'start') {
        chips.append(sampleChip(), createElement('span', 'fv-hint', 'or tap + for your own'));
      } else if (state.step === 'filed') {
        chips.append(nextChip(`list ${clientWord()}`));
      } else if (state.step === 'listed') {
        chips.append(nextChip('send'));
      } else if (state.step === 'await_file') {
        if (state.stagedFile) return;
        chips.append(sampleChip(), createElement('span', 'fv-hint', 'or tap + for your own'));
      } else if (state.step === 'done') {
        if (state.leadPhone) return;
        const book = createElement('a', 'fv-chip', 'Use the form instead');
        book.href = '#book';
        book.dataset.cta = 'chat-complete';
        chips.append(book);
      } else if (state.step === 'choice' || state.step === 'link') {
        chips.append(createElement('span', 'fv-hint', state.step === 'choice' ? 'Tap File in the chat above' : 'Tap File in the chat above to open the form'));
      }
    }

    function render() {
      if (disposed) return;
      renderFeed();
      renderChips();
      const canAttach = !state.busy && (state.step === 'start' || state.step === 'await_file');
      attachButton.disabled = !canAttach;
      attachButton.classList.toggle(
        'is-next',
        canAttach && !state.stagedFile,
      );
      messageInput.readOnly = state.busy;
      messageInput.placeholder =
        state.stagedFile ? 'Now tap send'
        : state.step === 'filed' ? `list ${clientWord()}`
        : state.step === 'listed' ? 'send'
        : state.step === 'done' && !state.leadPhone ? 'WhatsApp number'
        : state.step === 'done' && !state.leadDone ? 'Your name and firm' : 'Message';
      messageInput.inputMode = state.step === 'done' && !state.leadPhone ? 'tel' : 'text';
      stagedStrip.hidden = !state.stagedFile;
      if (state.stagedFile) {
        root.querySelector('[data-fv-staged-name]').textContent = state.stagedFile.name;
        root.querySelector('[data-fv-staged-size]').textContent = sizeLabel(state.stagedFile.size);
      }
      sheet.hidden = !state.sheetOpen;
      // The area below the chat has just changed height, so settle at the newest message.
      feed.scrollTop = feed.scrollHeight;
      updateStage();
    }

    function addMessage(side, message) {
      messageCounter += 1;
      state.messages.push({
        id: `fv-message-${messageCounter}`,
        side,
        time: timeLabel(),
        ...message,
      });
      render();
      return state.messages[state.messages.length - 1];
    }

    function clearTimers() {
      timerHandles.forEach((handle) => {
        clearTimeout(handle.timer);
        handle.resolve(false);
      });
      timerHandles.clear();
    }

    function wait(delay, expectedRun) {
      return new Promise((resolve) => {
        const handle = {
          timer: null,
          resolve: (value) => {
            timerHandles.delete(handle);
            resolve(value && !disposed && expectedRun === runId);
          },
        };
        handle.timer = setTimeout(() => handle.resolve(true), delay);
        timerHandles.add(handle);
      });
    }

    async function bot(message, delay = 750) {
      if (disposed) return false;
      const expectedRun = runId;
      state.busy = true;
      render();
      try {
        const active = await wait(delay, expectedRun);
        if (!active) return false;
        addMessage('in', message);
        return true;
      } finally {
        if (!disposed && expectedRun === runId) {
          state.busy = false;
          render();
        }
      }
    }

    function revokeSentUrl() {
      if (sentUrl) {
        URL.revokeObjectURL(sentUrl);
        sentUrl = null;
      }
    }

    function setStep(step) {
      state.step = step;
      (window.dataLayer = window.dataLayer || []).push({ event: 'chat_demo_step', chat_step: step });
      render();
    }

    function reset() {
      runId += 1;
      clearTimers();
      revokeSentUrl();
      state.step = 'start';
      state.messages = [];
      state.busy = false;
      state.stagedFile = null;
      state.sentFile = null;
      state.meta = null;
      state.sheetOpen = false;
      state.leadPhone = '';
      state.leadDone = false;
      startedAt = 0;
      activeLinkMessageId = null;
      fileInput.value = '';
      messageInput.value = '';
      render();
    }

    async function showList() {
      const sent = state.sentFile;
      if (!sent) {
        const completed = await bot({ text: 'Please attach the document again.' });
        if (completed) setStep('await_file');
        return;
      }
      const { client } = state.meta;
      const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      const completed = await bot({
        text: `Searched: Client: ${client}\n\n0. ${sent.name} · ${today}\n\nReply send to get it.`,
      }, 900);
      if (completed) setStep('listed');
    }

    async function sendBack() {
      const sent = state.sentFile;
      const meta = state.meta;
      if (!sent || !meta) {
        await bot({ text: 'Reply send to get your file back.' });
        return;
      }
      let completed = await bot(
        {
          file: {
            name: sent.name,
            sizeLabel: sizeLabel(sent.sizeBytes),
            href: sent.objectUrl,
          },
        },
        600,
      );
      if (!completed) return;
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      completed = await bot({
        text:
          (startedAt && seconds < 60 ? `Filed and found again in ${seconds} seconds.` : 'That’s it. Filed, and found again.') +
          '\n\nWant this for your firm? Type your WhatsApp number and we’ll contact you to arrange a 20-minute walkthrough. Your number goes to the FirmVault team.',
      }, 900);
      if (completed) setStep('done');
    }

    async function send(textValue) {
      if (state.busy) return;
      const text = textValue.trim();
      if (!text && !state.stagedFile) return;
      if (state.stagedFile && state.step === 'start') setStep('await_file');
      if (!startedAt) startedAt = Date.now();

      if (state.step === 'await_file') {
        if (!state.stagedFile) {
          addMessage('out', { text });
          await bot({
            text: 'Tap + and attach a document from your device, then send it.',
          });
          return;
        }
        const file = state.stagedFile;
        try {
          revokeSentUrl();
          sentUrl = URL.createObjectURL(file);
        } catch (error) {
          console.error('Could not create a local download URL for the selected file.', error);
          addMessage('in', {
            text: 'Something went wrong while filing. Please attach the document again.',
          });
          return;
        }
        state.sentFile = {
          name: file.name,
          sizeBytes: file.size,
          objectUrl: sentUrl,
        };
        state.stagedFile = null;
        addMessage('out', {
          text: text || undefined,
          file: { name: file.name, sizeLabel: sizeLabel(file.size) },
        });
        const completed = await bot({
          quote: { title: 'You', text: `${file.name} • 1 file` },
          text: 'Receiving files. Waiting one minute for more.',
          buttons: [
            { id: 'file', label: 'File' },
            { id: 'skip', label: 'Skip' },
            { id: 'cancel', label: 'Cancel' },
          ],
        });
        if (completed) setStep('choice');
        return;
      }

      addMessage('out', { text });
      if (state.step === 'start') {
        const completed = await bot({
          text: 'Hi! Send me a document to file.\nUse the sample file below, or tap + for your own.',
        });
        if (completed) setStep('await_file');
      } else if (state.step === 'filed') {
        const query = text.toLowerCase().match(/^(?:list|find)\b\s*(.*)$/);
        if (query && (!query[1] || query[1].includes(clientWord()))) await showList();
        else await bot({ text: `This demo holds one file. Type “list ${clientWord()}” to find it.` });
      } else if (state.step === 'listed') {
        if (/^send[\s0,]*$/i.test(text)) await sendBack();
        else await bot({ text: 'Reply send to get your file back.' });
      } else if (state.step === 'choice' || state.step === 'link') {
        await bot({ text: 'Please tap File above to continue.' });
      } else if (state.step === 'done') {
        await handleLead(text);
      }
    }

    // The one part of the chat that is real: it sends the number to the team.
    async function deliver(lead) {
      const expectedRun = runId;
      state.busy = true;
      render();
      let sent = true;
      try { await window.fvSendLead({ ...lead, source: 'chat', type: document.querySelector('#demo-form [name="type"]')?.value || '' }); }
      catch (error) { console.error('Could not send the number from the chat.', error); sent = false; }
      if (disposed || expectedRun !== runId) return null;
      state.busy = false;
      render();
      return sent;
    }

    async function handleLead(text) {
      if (state.leadDone) {
        await bot({ text: 'Thanks, we have your details. We’ll be in touch.' });
        return;
      }
      if (state.leadPhone) {
        const sent = await deliver({ phone: state.leadPhone, note: text });
        if (sent === null) return;
        state.leadDone = true;
        await bot({ text: sent ? 'Thank you. We’ll be in touch to arrange your walkthrough.' : 'We couldn’t add that, but we do have your number. We’ll be in touch.' }, 300);
        return;
      }
      const phone = (text.match(/\+?\d[\d\s()-]{8,18}\d/) || [''])[0];
      const digits = phone.replace(/\D/g, '').length;
      if (digits < 10 || digits > 15) {
        await bot({ text: 'Please type a full WhatsApp number, with at least 10 digits.' }, 400);
        return;
      }
      const sent = await deliver({ phone });
      if (sent === null) return;
      if (!sent) {
        await bot({ text: 'Sorry, that didn’t send. Please tap “Use the form instead” below.' }, 300);
        return;
      }
      state.leadPhone = phone;
      await bot({ text: `Got it. We’ll contact you on ${phone}.\nWhat’s your name and firm? It helps us prepare.` }, 300);
    }

    function openSheet(messageId) {
      activeLinkMessageId = messageId;
      state.sheetOpen = true;
      const isSample = state.sentFile && state.sentFile.name === SAMPLE_NAME;
      root.querySelector('[data-fv-client]').value = isSample ? 'Sharma Traders' : 'Patil & Co';
      root.querySelector('[data-fv-year]').value = 'FY27';
      root.querySelector('[data-fv-period]').value = isSample ? 'Q2' : '';
      selectedTags = [isSample ? 'GST Return' : 'Agreement'];
      renderTags();
      render();
      root.querySelector('[data-fv-client]').focus();
    }

    function closeSheet(reenableLink) {
      state.sheetOpen = false;
      if (reenableLink && activeLinkMessageId) {
        const message = state.messages.find((item) => item.id === activeLinkMessageId);
        if (message) message.buttonsUsed = false;
      }
      render();
      if (reenableLink && activeLinkMessageId) {
        const linkButton = feed.querySelector(
          `[data-message-id="${activeLinkMessageId}"] [data-button-id="link"]`,
        );
        linkButton?.focus();
      }
      activeLinkMessageId = null;
    }

    function renderTags() {
      tagsContainer.replaceChildren();
      tagOptions.forEach((tag) => {
        const button = createElement('button', 'fv-tag', tag);
        button.type = 'button';
        button.setAttribute('aria-pressed', String(selectedTags.includes(tag)));
        button.addEventListener('click', () => {
          selectedTags = selectedTags.includes(tag)
            ? selectedTags.filter((item) => item !== tag)
            : [...selectedTags, tag];
          button.setAttribute('aria-pressed', String(selectedTags.includes(tag)));
        });
        tagsContainer.append(button);
      });
    }

    async function submitFiling() {
      const meta = {
        client: root.querySelector('[data-fv-client]').value,
        period: `${root.querySelector('[data-fv-period]').value} ${root.querySelector('[data-fv-year]').value}`.trim(),
        tags: selectedTags.length ? [...selectedTags] : ['Untagged'],
      };
      closeSheet(false);
      state.meta = meta;
      const sent = state.sentFile;
      if (!sent) {
        setStep('await_file');
        await bot({
          text: 'Something went wrong while filing. Please attach the document again.',
        });
        return;
      }
      try {
        const completed = await bot({
          quote: { title: 'You', text: `${sent.name} • 1 file` },
          text:
            'Filed 1 file.\n' +
            `Client: ${meta.client}\n` +
            `Period: ${meta.period}\n` +
            `Tags: ${meta.tags.join(', ')}\n` +
            `${sent.name}   ${sizeLabel(sent.sizeBytes)}`,
        });
        if (completed) setStep('filed');
      } catch (error) {
        console.error('Could not complete the local filing demo.', error);
        if (disposed) return;
        revokeSentUrl();
        state.sentFile = null;
        state.stagedFile = null;
        state.busy = false;
        setStep('await_file');
        addMessage('in', {
          text: 'Something went wrong while filing. Please attach the document again.',
        });
      }
    }

    function handleButton(messageId, buttonId) {
      if (state.busy) return;
      const message = state.messages.find((item) => item.id === messageId);
      if (!message || message.buttonsUsed) return;
      message.buttonsUsed = true;
      render();

      if (state.step === 'choice') {
        if (buttonId === 'file') {
          addMessage('out', {
            quote: { title: 'FirmVault', text: 'Receiving files. Waiting one minute for more.' },
            text: 'File',
          });
          void bot({
            text: 'Ready to file 1 file. Tap File. It works once and expires in 15 minutes.',
            buttons: [{ id: 'link', label: 'File' }],
          }).then((completed) => {
            if (completed) setStep('link');
          }).catch((error) => console.error('Could not show the filing link.', error));
        } else if (buttonId === 'skip') {
          addMessage('out', { text: 'Skip' });
          void bot({
            text: 'Kept in Pending. You can file it later from the dashboard.\nFor this demo, choose File to carry on.',
            buttons: [
              { id: 'file', label: 'File' },
              { id: 'cancel', label: 'Cancel' },
            ],
          }).catch((error) => console.error('Could not show the Skip response.', error));
        } else if (buttonId === 'cancel') {
          addMessage('out', { text: 'Cancel' });
          revokeSentUrl();
          state.sentFile = null;
          void bot({ text: 'Deleted. Send another document to try again.' })
            .then((completed) => {
              if (completed) setStep('await_file');
            })
            .catch((error) => console.error('Could not show the Cancel response.', error));
        }
      } else if (state.step === 'link' && buttonId === 'link') {
        openSheet(messageId);
      }
    }

    // Most visitors won't attach a client document to a website they've just met.
    function sampleFile() {
      const text = 'BT /F1 20 Tf 72 720 Td (FirmVault sample document) Tj ET';
      const objects = [
        '<</Type/Catalog/Pages 2 0 R>>',
        '<</Type/Pages/Kids[3 0 R]/Count 1>>',
        '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
        `<</Length ${text.length}>>stream\n${text}\nendstream`,
        '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
      ];
      let pdf = '%PDF-1.4\n';
      const offsets = objects.map((object, index) => {
        const offset = pdf.length;
        pdf += `${index + 1} 0 obj${object}endobj\n`;
        return offset;
      });
      const xref = pdf.length;
      pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
      pdf += `trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
      return new File([pdf], SAMPLE_NAME, { type: 'application/pdf' });
    }

    function sendSample() {
      if (state.busy || (state.step !== 'await_file' && state.step !== 'start')) return;
      if (state.step === 'start') setStep('await_file');
      state.stagedFile = sampleFile();
      safeSend('');
    }

    function safeSend(text) {
      void send(text).catch((error) => console.error('Could not continue the demo.', error));
    }

    // With nothing typed, the send button sends the suggested reply.
    function sendTyped() {
      if (state.busy) return;
      const text = messageInput.value;
      const suggested = chips.querySelector('.cv-start-chip');
      if (!text.trim() && !state.stagedFile && suggested) {
        suggested.click();
        return;
      }
      messageInput.value = '';
      safeSend(text);
    }

    function handleKeyDown(event) {
      if (state.sheetOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeSheet(true);
          return;
        }
        if (event.key === 'Tab') {
          const controls = [...sheetPanel.querySelectorAll(
            'button:not(:disabled), select:not(:disabled)',
          )];
          if (!controls.length) return;
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (!sheetPanel.contains(document.activeElement)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          } else if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (
        event.key === 'Enter' &&
        event.target === messageInput
      ) {
        event.preventDefault();
        sendTyped();
      }
    }

    root.querySelector('[data-fv-reset]').addEventListener('click', reset);
    attachButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      state.stagedFile = file;
      render();
      messageInput.focus();
    });
    root.querySelector('[data-fv-remove]').addEventListener('click', () => {
      state.stagedFile = null;
      render();
    });
    root.querySelector('[data-fv-send]').addEventListener('click', () => {
      sendTyped();
    });
    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-fv-sample]')) {
        sendSample();
        return;
      }
      const chip = event.target.closest('[data-fv-chip]');
      if (chip && root.contains(chip)) {
        safeSend(chip.dataset.fvChip);
        return;
      }
      const button = event.target.closest('[data-button-id]');
      const message = button && button.closest('[data-message-id]');
      if (button && message && root.contains(button)) {
        handleButton(message.dataset.messageId, button.dataset.buttonId);
      }
    });
    root.querySelector('[data-fv-sheet-cancel]').addEventListener('click', () => closeSheet(true));
    root.querySelector('[data-fv-file-submit]').addEventListener('click', () => {
      void submitFiling().catch((error) => {
        console.error('Could not file the selected document in the demo.', error);
      });
    });
    sheet.addEventListener('click', (event) => {
      if (event.target === sheet) closeSheet(true);
    });
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pagehide', () => {
      disposed = true;
      runId += 1;
      clearTimers();
      revokeSentUrl();
      document.removeEventListener('keydown', handleKeyDown);
    }, { once: true });

    renderTags();
    render();
  }

  roots.forEach(initialize);
})();
