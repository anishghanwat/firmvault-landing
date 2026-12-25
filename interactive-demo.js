(() => {
  const roots = document.querySelectorAll('[data-fv-demo]');
  const tagOptions = ['Agreement', 'GST', 'KYC', 'Bank statement', 'Notice'];
  const SAMPLE_NAME = 'Sharma_GST_Sep.pdf';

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
    let selectedTags = ['Agreement'];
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
        .toLowerCase();
    }

    function createElement(tag, className, text) {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (text !== undefined) element.textContent = text;
      return element;
    }

    function currentStage() {
      if (
        state.step === 'start' ||
        state.step === 'await_file' ||
        state.step === 'choice'
      ) return 'forward';
      if (state.step === 'link') return 'file';
      if (state.step === 'filed') return 'organise';
      return 'retrieve';
    }

    function updateStage() {
      const stage = currentStage();
      if (lastStage !== stage) {
        lastStage = stage;
        root.dataset.stage = stage;
      }
      root.querySelectorAll('[data-fv-stage]').forEach((item) => {
        if (item.dataset.fvStage === stage) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
      if (section) {
        section.classList.add('fv-demo-active');
        section.querySelectorAll('[data-chat-chapter]').forEach((item, index) => {
          const itemStage = ['forward', 'file', 'organise', 'retrieve'][index];
          const current = itemStage === stage;
          item.classList.toggle('is-current', current);
          item.setAttribute('aria-hidden', String(!current));
        });
      }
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
        createElement('small', 'fv-file-size', `PDF · ${file.sizeLabel}`),
      );
      card.append(details);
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
        const ticks = createElement('i', 'fv-ticks', '✓✓');
        ticks.setAttribute('aria-label', 'Delivered');
        footer.append(ticks);
      }
      bubble.append(footer);

      if (message.buttons) {
        const buttonList = createElement('div', 'fv-message-buttons');
        message.buttons.forEach((item) => {
          const button = createElement('button', '', item.label);
          button.type = 'button';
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
        fragment.append(
          createElement('div', 'fv-pill', 'Today'),
          createElement('div', 'fv-message is-in', 'Hi, I’m FirmVault. Send me a client’s document and I’ll help you file it, then find it again.'),
          createElement('div', 'fv-pill', 'This is a live demo. Start with the green button.'),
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

    function renderChips() {
      chips.replaceChildren();
      if (state.busy) return;
      if (state.step === 'start') {
        const quick = createElement('button', 'fv-chip cv-start-chip', 'File a sample document');
        quick.type = 'button';
        quick.dataset.fvSample = '';
        const hi = createElement('button', 'fv-chip', 'Hi');
        hi.type = 'button';
        hi.dataset.fvChip = 'Hi';
        chips.append(quick, hi);
      } else if (state.step === 'filed') {
        const find = createElement('button', 'fv-chip', 'Find');
        find.type = 'button';
        find.dataset.fvChip = 'Find';
        chips.append(find);
      } else if (state.step === 'listed') {
        const send = createElement('button', 'fv-chip', 'Send 0');
        send.type = 'button';
        send.dataset.fvChip = 'Send 0';
        chips.append(send);
      } else if (state.step === 'await_file') {
        if (state.stagedFile) return;
        const sample = createElement('button', 'fv-chip', 'Use a sample file');
        sample.type = 'button';
        sample.dataset.fvSample = '';
        chips.append(sample, createElement('span', 'fv-hint', 'or tap + to attach your own'));
      } else if (state.step === 'done') {
        if (state.leadPhone) return;
        const book = createElement('a', 'fv-chip', 'Use the form instead');
        book.href = '#book';
        book.dataset.cta = 'chat-complete';
        chips.append(book);
      } else if (state.step === 'choice' || state.step === 'link') {
        chips.append(createElement('span', 'fv-hint', 'Use the buttons in the chat above'));
      }
    }

    function render() {
      if (disposed) return;
      renderFeed();
      renderChips();
      attachButton.disabled = state.busy || state.step !== 'await_file';
      attachButton.classList.toggle(
        'is-next',
        !state.busy && state.step === 'await_file' && !state.stagedFile,
      );
      messageInput.readOnly = state.busy;
      messageInput.placeholder =
        state.step === 'await_file' ? 'Attach a document, then send'
        : state.step === 'done' && !state.leadPhone ? 'Your WhatsApp number'
        : state.step === 'done' && !state.leadDone ? 'Your name and firm' : 'Message';
      messageInput.inputMode = state.step === 'done' && !state.leadPhone ? 'tel' : 'text';
      stagedStrip.hidden = !state.stagedFile;
      if (state.stagedFile) {
        root.querySelector('[data-fv-staged-name]').textContent = state.stagedFile.name;
        root.querySelector('[data-fv-staged-size]').textContent = sizeLabel(state.stagedFile.size);
      }
      sheet.hidden = !state.sheetOpen;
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
      const today = new Date().toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      });
      const rows = [
        `${sent.name} ${today}`,
        'Sharma_GST_Sep.pdf 19 Nov',
        'Patil_Bank_Stmt_Oct.pdf 19 Nov',
        'KYC_PAN_Scan.pdf 18 Nov',
        'Lease_Agreement_v3.pdf 18 Nov',
        'ITR_AY26_Acknowledgement.pdf 17 Nov',
        'Audit_Schedule_Q2.pdf 17 Nov',
        'Legal_Notice_Reply.pdf 15 Nov',
        'Property_Papers_Scan.pdf 14 Nov',
        'Bank_Stmt_Sep.pdf 14 Nov',
      ];
      const completed = await bot(
        {
          text:
            'Showing 1–10 of 21, newest first.\n' +
            rows.map((row, index) => `${index}. ${row}`).join('\n') +
            '\nReply “send 0,1” to get some of this list, or “send” for all of it.',
          buttons: [{ id: 'more', label: 'More' }],
        },
        900,
      );
      if (completed) setStep('listed');
    }

    async function sendBack() {
      const sent = state.sentFile;
      const meta = state.meta;
      if (!sent || !meta) {
        await bot({ text: 'Reply “send 0” to get your file back.' });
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
      completed = await bot(
        {
          quote: { title: 'You', text: 'Send 0' },
          text: `Sending 1 file.\n${sent.name}   ${meta.client}   ${meta.tags[0]}`,
        },
        500,
      );
      if (!completed) return;
      completed = await bot(
        {
          text:
            '✓ Document retrieved. Access logged.\n' +
            'That’s the full loop: forward, file, find, retrieve.\n' +
            'Tap the file above to download it.',
        },
        600,
      );
      if (!completed) return;
      completed = await bot({
        text:
          'That was the demo. Want this for your firm?\n' +
          'Type your WhatsApp number and we’ll contact you to arrange a 20-minute walkthrough. Your number goes to the FirmVault team.',
      }, 900);
      if (completed) setStep('done');
    }

    async function send(textValue) {
      if (state.busy) return;
      const text = textValue.trim();
      if (!text && !state.stagedFile) return;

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
          text: 'Receiving files.\nFile it now, skip and file later, or cancel to delete them.',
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
          text: 'Hi! Send me a document to file.\nUse the sample file below, or tap + to attach your own.',
        });
        if (completed) setStep('await_file');
      } else if (state.step === 'filed') {
        if (/^find\b/i.test(text)) await showList();
        else await bot({ text: 'Type “Find” to see what’s in the vault.' });
      } else if (state.step === 'listed') {
        const match = text.toLowerCase().match(/^send\s*([\d,\s]*)$/);
        if (!match) {
          await bot({ text: 'Reply “send 0” to get your file back.' });
        } else if (match[1].trim() && !/^0[,\s]*$/.test(match[1].trim())) {
          await bot({
            text: 'Only item 0 is your real file here. The rest are samples.\nTry “send 0”.',
          });
        } else {
          await sendBack();
        }
      } else if (state.step === 'choice' || state.step === 'link') {
        await bot({ text: 'Please use the buttons above to continue.' });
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
      root.querySelector('[data-fv-client]').value = isSample ? 'Sharma Traders' : 'Nexosk';
      root.querySelector('[data-fv-period]').value = isSample ? 'September 2026' : 'FY27';
      selectedTags = [isSample ? 'GST' : 'Agreement'];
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
        period: root.querySelector('[data-fv-period]').value,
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
            `Tag: ${meta.tags.join(', ')}\n` +
            `File type: ${(sent.name.split('.').pop() || 'file').toUpperCase()}\n` +
            `Period: ${meta.period}\n` +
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
            quote: { title: 'FirmVault', text: 'Receiving files.' },
            text: 'File',
          });
          void bot({
            text: 'Received 1 file.\nTap Link to file them. It works once and expires in 15 minutes.',
            buttons: [{ id: 'link', label: '↗  Link' }],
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
      } else if (state.step === 'listed' && buttonId === 'more') {
        addMessage('out', { text: 'More' });
        void bot({
          text: 'This demo shows the first 10.\nReply “send 0” to get your file.',
        }).catch((error) => console.error('Could not show the More response.', error));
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
        if (state.busy) return;
        const text = messageInput.value;
        messageInput.value = '';
        safeSend(text);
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
      if (state.busy) return;
      const text = messageInput.value;
      messageInput.value = '';
      safeSend(text);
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
