# Ai-Money Maker: simple dataset and voice guide

Prepared: 5 December 2026.

## Your files

- **`data.jsonl`**: 20 fictional conversation examples. Each line contains one JSON object with `messages`: a system instruction, a user request, and an example assistant response.
- **This guide**: what the file does, the actual model names configured in the application, and what is still needed.

The file is UTF-8 and includes English, Hindi and Marathi examples. All business figures and scenarios are synthetic. There are no real recordings, customer records, keys, phone numbers or manager identities.

## Important: this is not a trained model

Think of the file as a small collection of “question and ideal answer” examples.

Creating or uploading this file does not itself train a model, connect speech, or place a call. Twenty examples are a starter set for reviewing desired behaviour, not evidence of sufficient training data, safety, multilingual quality or production accuracy.

**SIE upload compatibility is not established.** The official public material reviewed describes inference, model serving and support for serving fine-tuned models, but did not establish a dashboard training-upload feature or its required JSONL schema. Serving a fine-tuned model and training one from a JSONL upload are different things. This file uses a common chat-message layout; it is not a confirmed SIE dashboard upload format.

These plain-language conversation outputs are also not a drop-in replacement for the app's existing structured JSON analysis responses. Any model customization would need to preserve each calling service's response schema.

## What you should do, step by step

1. Download `data.jsonl` from this chat, or find it in the workspace Explorer.
2. Open your SIE dashboard yourself. Do not paste API keys into this chat or the dataset.
3. If there is a dataset or training-upload screen, first check its instructions for the accepted file schema, supported base model, minimum examples, data retention and cost. It may be an evaluation upload rather than a training upload.
4. If it requires `messages` with `role` and `content`, compare its full requirements with this file. If it expects `prompt`/`completion`, another schema, labels, or audio, do not upload this file unchanged.
5. If no compatible upload option exists, stop. Send a screenshot of the screen or its documentation with all keys and personal details hidden. The file can then be converted to the documented format.
6. Do not select **Train**, **Deploy**, reserve a GPU, enable AI, or start a live evaluation until the price, format and supported model are confirmed and you approve that action.

No upload or dashboard access was performed in preparing these files.

## Exact model names configured in the app

These were checked against the backend source. “Configured” means the code names the model; it does **not** prove that a live request succeeded or that your current SIE account can access it. No live runtime overrides or secrets were inspected.

| Purpose | Exact configured model / pipeline name | What it does |
| --- | --- | --- |
| Manager report analysis, reply review, social summaries and companion text analysis | `Qwen/Qwen3-4B-Instruct-2507` | Produces text/structured analysis through Superlinked SIE chat completions |
| Image invoice / receipt OCR | `zai-org/GLM-OCR` | Reads text from an image |
| PDF document processing | `docling` | Document-processing pipeline, not a conversational voice model |
| Invoice field extraction | `urchade/gliner_multi-v2.1` | Identifies labelled invoice entities from text |
| Audio transcription, by default | `nvidia/parakeet-tdt-0.6b-v3` | Converts audio to text; it does not create speech |
| Text-to-speech | **None currently integrated** | A separate speech provider and implementation are still needed |

The configured transcription identifier can be overridden by the app's audio/call transcription settings. This guide reports source defaults only.

**Availability warning:** Superlinked's public model page checked on 5 December 2026 lists `Qwen/Qwen3-4B-Instruct-2507` as **“Not on Serverless (run in your cloud)”**. Its presence in source is not proof that the existing Serverless connection can run it. Do not silently swap the model or launch paid hosting. Confirm the endpoint and account availability first.

The user's example names OpenAI **`tts-1`**, voice **`alloy`**. These are an illustrative external speech-model and voice choice, **not an implemented Superlinked SIE model or an app capability verified here**. A SIE key alone does not authorize OpenAI usage. Confirm the chosen speech provider's current API, access and charges before implementation.

## Your proposed voice flow, in simple terms

1. **Prompt:** an owner-approved instruction or question.
2. **Language model:** returns the proposed words.
3. **Review:** confirm that the wording is correct and approved for the intended recipient.
4. **Text-to-speech:** a separate service turns the approved words into audio.
5. **Calling service:** an implemented media adapter plays the audio to a consenting recipient.

A model completion is not an audio file. A text-to-speech response is not a completed phone call. Superlinked SIE is not established here as a telephony service. No working Superlinked/Exotel call-media connection was verified or added.

The JSONL file contains **text examples only**. It does not train a voice, clone a voice, include pronunciation recordings, or create a speech model.

## What is still needed for voice calling

- Confirmation that the chosen language model is available on your intended SIE endpoint.
- A selected speech provider, documented API, supported languages and voice, owner-scoped credentials and agreed cost limits.
- A working calling/media adapter, suitable audio format, phone setup and verified call-status handling.
- Recorded recipient permission and explicit owner approval for each call; identify the AI-assisted nature of the interaction.
- Enforced backend access controls, request limits, emergency stop and clear failure states for both speech generation and calling.
- Offline contract tests first. Any live model, speech or call trial requires separate explicit approval.

**Safety:** model calls, speech generation and telephone calls may each have separate charges, even if FraudGuard is off or rejects telemetry. Creating these local text files does not invoke any of those services. No AI/FraudGuard toggle, key, app code or deployment was changed, and nothing was pushed to Git.

## What the examples cover

| Lines | Coverage |
| --- | --- |
| 1–3 | Finance report request, collection shortfall, neutral follow-up |
| 4–7 | Sales, Production, HR and Marketing summaries |
| 8–9 | Reminder wording and missing-delivery safeguard |
| 10–11 | Hindi and Marathi spoken drafts |
| 12 | Malicious instructions embedded in a manager report |
| 13–14 | No voice-based lie detection; neutral clarification |
| 15–16 | Non-medical guidance and unverified bank messages |
| 17–18 | AI-off / missing-key protection; no false calling success |
| 19–20 | Missing comparison data; consent and individual call approval |

These are desired-response examples, **not results from executing the app or testing a model**. Do not call them live test proof. Real validation needs a separately held-out dataset and checking model responses against the app's required schemas.

## Sources checked

- Configured implementation and execution paths: [SIE_MODELS.md](SIE_MODELS.md)
- Superlinked SIE FAQ: https://superlinked.com/docs/cloud/faq
- Model catalogue: https://superlinked.com/models.md
- Configured Qwen model availability: https://superlinked.com/models/qwen-qwen3-4b-instruct-2507.md
- Inference versus serving custom/fine-tuned models: https://superlinked.com/blog/what-is-sie
