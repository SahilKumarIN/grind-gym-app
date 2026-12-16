import { Feather } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AlertBox from "./AlertBox";

type AlertType = "SUCCESS" | "ERROR" | "WARNING" | "GENERAL";

interface OTPModalProps {
  visible: boolean;
  email: string;
  onClose: () => void;
  onVerify: (otp: string) => Promise<void>;
  onResend: () => Promise<void>;
}

const OTP_LENGTH = 6;
const RESEND_INTERVAL = 30;

const OTPModal = ({
  visible,
  email,
  onClose,
  onVerify,
  onResend,
}: OTPModalProps) => {
  const { bottom } = useSafeAreaInsets();

  const inputRef = useRef<TextInput>(null);

  const [otp, setOtp] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_INTERVAL);

  const [alert, setAlert] = useState<{
    message: string;
    type: AlertType;
    id: number;
  }>({
    message: "",
    type: "GENERAL",
    id: 0,
  });

  const busy = verifying || resending;

  const showAlert = (message: string, type: AlertType) => {
    setAlert((prev) => ({
      message,
      type,
      id: prev.id + 1,
    }));
  };

  // Reset when the modal opens
  useEffect(() => {
    if (visible) {
      setOtp("");
      setCountdown(RESEND_INTERVAL);
      setAlert((prev) => ({
        ...prev,
        message: "",
      }));
    }
  }, [visible]);

  // Resend countdown
  useEffect(() => {
    if (!visible || countdown <= 0) return;

    const timer = setTimeout(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [visible, countdown]);

  // Handle OTP input
  const handleChange = (value: string) => {
    const numericValue = value.replace(/[^0-9]/g, "").slice(0, OTP_LENGTH);

    setOtp(numericValue);
  };

  // Verify OTP
  const handleVerify = async () => {
    if (busy) return;

    if (otp.length !== OTP_LENGTH) {
      showAlert("Please enter the complete verification code.", "WARNING");
      return;
    }

    try {
      setVerifying(true);
      Keyboard.dismiss();

      await onVerify(otp);
    } catch (error) {
      showAlert(
        error instanceof Error
          ? error.message
          : "Verification failed. Please try again.",
        "ERROR",
      );
    } finally {
      setVerifying(false);
    }
  };

  // Resend OTP
  const handleResend = async () => {
    if (countdown > 0 || busy) return;

    try {
      setResending(true);

      await onResend();

      setOtp("");
      setCountdown(RESEND_INTERVAL);

      showAlert("A new verification code has been sent.", "SUCCESS");
    } catch (error) {
      showAlert(
        error instanceof Error
          ? error.message
          : "Unable to resend the verification code.",
        "ERROR",
      );
    } finally {
      setResending(false);
    }
  };

  const handleClose = () => {
    if (busy) return;

    Keyboard.dismiss();
    onClose();
  };

  const formatCountdown = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds,
    ).padStart(2, "0")}`;
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.container}>
        {/* Backdrop */}
        <Pressable
          style={styles.backdrop}
          onPress={handleClose}
          disabled={busy}
        />

        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          pointerEvents="box-none"
        >
          <View style={[styles.modalContainer, { paddingBottom: bottom + 24 }]}>
            {/* Sheet Handle */}
            <View style={styles.handle} />

            {/* Close Button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleClose}
              disabled={busy}
              accessibilityLabel="Close verification modal"
              hitSlop={10}
            >
              <Feather name="x" size={22} color="#737373" />
            </TouchableOpacity>

            {/* Verification Icon */}
            <View style={styles.iconContainer}>
              <Feather name="shield" size={34} color="#166534" />
            </View>

            {/* Heading */}
            <Text style={styles.heading}>Verify your email</Text>

            <Text style={styles.subHeading}>
              Enter the 6-digit verification code sent to
            </Text>

            <Text style={styles.email}>{email}</Text>

            {/* OTP Input */}
            <View style={styles.otpWrapper}>
              <Pressable
                style={styles.otpContainer}
                onPress={() => inputRef.current?.focus()}
              >
                {Array.from({ length: OTP_LENGTH }).map((_, index) => {
                  const digit = otp[index] || "";

                  const isActive =
                    isFocused && index === Math.min(otp.length, OTP_LENGTH - 1);

                  return (
                    <View
                      key={index}
                      style={[
                        styles.otpBox,
                        digit !== "" && styles.filledBox,
                        isActive && styles.activeBox,
                      ]}
                    >
                      <Text style={styles.otpText}>{digit}</Text>

                      {isActive && !digit && <View style={styles.cursor} />}
                    </View>
                  );
                })}
              </Pressable>

              {/* Actual TextInput */}
              <TextInput
                ref={inputRef}
                value={otp}
                onChangeText={handleChange}
                keyboardType="number-pad"
                maxLength={OTP_LENGTH}
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                editable={!busy}
                caretHidden
                style={styles.hiddenInput}
                accessibilityLabel="Six digit verification code"
              />
            </View>

            {/* Verify Button */}
            <TouchableOpacity
              style={[
                styles.verifyButton,
                (otp.length !== OTP_LENGTH || busy) && styles.disabledButton,
              ]}
              activeOpacity={0.8}
              disabled={otp.length !== OTP_LENGTH || busy}
              onPress={handleVerify}
            >
              {verifying ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="white" />

                  <Text style={styles.buttonText}>Verifying...</Text>
                </View>
              ) : (
                <Text style={styles.buttonText}>Verify OTP</Text>
              )}
            </TouchableOpacity>

            {/* Resend OTP */}
            <View style={styles.resendContainer}>
              <Text style={styles.resendText}>Didn't receive the code?</Text>

              <TouchableOpacity
                disabled={countdown > 0 || busy}
                onPress={handleResend}
              >
                {resending ? (
                  <ActivityIndicator size="small" color="#166534" />
                ) : (
                  <Text
                    style={[
                      styles.resendLink,
                      countdown > 0 && styles.countdownText,
                    ]}
                  >
                    {countdown > 0
                      ? `Resend code in ${formatCountdown(countdown)}`
                      : "Resend Code"}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Animated Alert */}
        <AlertBox
          key={alert.id}
          message={alert.message}
          type={alert.type}
          duration={3000}
          onDismiss={() =>
            setAlert((prev) =>
              prev.id === alert.id ? { ...prev, message: "" } : prev,
            )
          }
        />
      </View>
    </Modal>
  );
};

export default OTPModal;

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  keyboardContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalContainer: {
    backgroundColor: "white",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 10,
    backgroundColor: "#D4D4D4",
    alignSelf: "center",
    marginBottom: 16,
  },
  closeButton: {
    alignSelf: "flex-end",
    padding: 4,
  },
  iconContainer: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 20,
  },
  heading: {
    fontSize: 26,
    fontWeight: "700",
    color: "#166534",
    textAlign: "center",
  },
  subHeading: {
    fontSize: 14,
    color: "#737373",
    textAlign: "center",
    lineHeight: 22,
    marginTop: 10,
  },
  email: {
    fontSize: 15,
    fontWeight: "600",
    color: "#262626",
    textAlign: "center",
    marginTop: 4,
  },
  otpWrapper: {
    position: "relative",
    marginVertical: 28,
  },
  otpContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  otpBox: {
    flex: 1,
    height: 58,
    backgroundColor: "#F5F6F5",
    borderWidth: 1,
    borderColor: "#E5E5E5",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  activeBox: {
    borderWidth: 2,
    borderColor: "#166534",
    backgroundColor: "#F0FDF4",
  },
  filledBox: {
    borderColor: "#BBF7D0",
    backgroundColor: "#F0FDF4",
  },
  otpText: {
    fontSize: 24,
    fontWeight: "700",
    color: "#166534",
  },
  cursor: {
    position: "absolute",
    width: 2,
    height: 24,
    backgroundColor: "#166534",
  },
  hiddenInput: {
    position: "absolute",
    width: "100%",
    height: "100%",
    opacity: 0,
  },
  verifyButton: {
    backgroundColor: "#166534",
    minHeight: 54,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledButton: {
    opacity: 0.5,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "white",
  },
  loadingContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  resendContainer: {
    alignItems: "center",
    gap: 8,
    marginTop: 24,
    marginBottom: 8,
  },
  resendText: {
    fontSize: 14,
    color: "#737373",
  },
  resendLink: {
    fontSize: 14,
    fontWeight: "600",
    color: "#166534",
  },
  countdownText: {
    color: "#737373",
  },
});
