import { useAppShellOverlay } from "../components/layout/AppShell";
import { MockConnecting } from "../components/mock/MockConnecting";
import { MockLobby } from "../components/mock/MockLobby";
import { MockStudio } from "../components/mock/MockStudio";
import { useMockInterviewSession } from "../hooks/useMockInterviewSession";

const FALLBACK_TOPICS = [
  { label: "Python", value: "python" },
  { label: "Java", value: "java" },
  { label: "System Design", value: "system-design" },
  { label: "Ruby", value: "ruby" },
  { label: "Go / Golang", value: "go" }
];

export default function MockInterview() {
  const mock = useMockInterviewSession();
  useAppShellOverlay(mock.stage !== "lobby");

  if (mock.stage === "connecting") {
    return (
      <MockConnecting
        source={mock.source}
        topicFilter={mock.topicFilter}
        role={mock.role}
        company={mock.company}
        difficulty={mock.difficulty}
        strictness={mock.strictness}
        onCancel={mock.cancelStart}
      />
    );
  }

  if (mock.stage === "lobby") {
    return (
      <MockLobby
        voiceOnly={mock.voiceOnly}
        onMode={mock.chooseMode}
        startError={mock.startError}
        restoring={mock.restoring}
        role={mock.role}
        onRoleChange={mock.setRole}
        company={mock.company}
        onCompanyChange={mock.setCompany}
        strictness={mock.strictness}
        onStrictnessChange={mock.setStrictness}
        source={mock.source}
        onSourceChange={mock.setSource}
        topicFilter={mock.topicFilter}
        onTopicFilterChange={mock.setTopicFilter}
        topics={mock.topicsQuery.data ?? FALLBACK_TOPICS}
        resumeId={mock.resumeId}
        onResumeIdChange={mock.setResumeId}
        resumes={mock.resumesQuery.data ?? []}
        resumeAiConsent={mock.resumeAiConsent}
        onResumeAiConsentChange={mock.setResumeAiConsent}
        onUploadResume={(file) => mock.uploadResume.mutate(file)}
        uploadingResume={mock.uploadResume.isPending}
        difficulty={mock.difficulty}
        onDifficultyChange={mock.setDifficulty}
        duration={mock.duration}
        onDurationChange={mock.setDuration}
        voiceStatus={mock.voiceStatus}
        speaking={mock.speaking}
        onPreviewVoice={mock.previewVoice}
        onStart={mock.start}
      />
    );
  }

  return (
    <MockStudio
      role={mock.role}
      company={mock.company}
      source={mock.source}
      topicFilter={mock.topicFilter}
      strictness={mock.strictness}
      phase={mock.phase}
      remainingSeconds={mock.remainingSeconds}
      speaking={mock.speaking}
      voiceName={mock.voiceName}
      muted={mock.muted}
      isFullscreen={mock.isFullscreen}
      onToggleMute={() => {
        if (!mock.speaking) mock.setMuted(!mock.muted);
      }}
      onEnterFullscreen={mock.enterFullscreen}
      onExitFullscreen={mock.exitFullscreen}
      ending={mock.ending}
      streaming={mock.streaming}
      isOnline={mock.isOnline}
      connectionError={mock.connectionError}
      onEndSession={mock.endSession}
      messages={mock.messages}
      messagesEndRef={mock.messagesEndRef}
      voiceOnly={mock.voiceOnly}
      activity={mock.activity}
      answer={mock.answer}
      onAnswerChange={mock.setAnswer}
      onRespond={mock.respond}
      speech={{
        ...mock.speech,
        start: () => {
          if (!mock.speaking) mock.speech.start();
        }
      }}
      integrityEvents={mock.integrityEvents}
    />
  );
}
