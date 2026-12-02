import { KeyRound, UserRound } from "lucide-react";
import { SectionHeading } from "../../components/SectionHeading.jsx";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  changePassword,
} from "./api.js";
import { useAuth, sessionKey } from "../auth/useAuth.js";
import { FormField } from "../../components/FormField.jsx";
import { StatusPanel } from "../../components/StatusPanel.jsx";
import { Avatar } from "./Avatar.jsx";

const unifiedSchema = z
  .object({
    fullName: z
      .string()
      .transform((v) => v.trim().normalize("NFC"))
      .refine(
        (v) => [...v].length >= 2 && [...v].length <= 100,
        "Họ tên phải có 2–100 ký tự.",
      ),
    currentPassword: z.string().default(""),
    newPassword: z.string().default(""),
    confirmPassword: z.string().default(""),
  })
  .superRefine((v, ctx) => {
    const wantsPassword = Boolean(
      v.currentPassword || v.newPassword || v.confirmPassword,
    );
    if (!wantsPassword) return;
    if (v.currentPassword.length < 8 || v.currentPassword.length > 72) {
      ctx.addIssue({
        code: "custom",
        path: ["currentPassword"],
        message: "Nhập mật khẩu hiện tại (8–72 ký tự).",
      });
    }
    if (v.newPassword.length < 8 || v.newPassword.length > 72) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "Mật khẩu mới phải có 8–72 ký tự.",
      });
    }
    if (v.newPassword !== v.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Xác nhận mật khẩu mới không khớp.",
      });
    }
  });

function ProfileForm({ user }) {
  const { data: auth } = useAuth();
  const client = useQueryClient();
  const [notice, setNotice] = useState("");
  const [fileError, setFileError] = useState("");
  const fileInput = useRef(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(unifiedSchema),
    defaultValues: {
      fullName: user.fullName,
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const updateCaches = async (data) => {
    await Promise.all([
      client.cancelQueries({ queryKey: sessionKey }),
      client.cancelQueries({ queryKey: ["profile", "me"] }),
    ]);
    if (client.getQueryData(sessionKey)?.user.id !== data.id) return;
    client.setQueryData(sessionKey, (current) => ({ ...current, user: data }));
    client.setQueryData(["profile", "me", data.id], data);
  };

  const save = useMutation({
    mutationFn: async (input) => {
      const nameChanged = input.fullName !== user.fullName;
      const passwordFilled = Boolean(
        input.currentPassword || input.newPassword || input.confirmPassword,
      );
      let updatedUser = user;
      if (nameChanged) {
        updatedUser = await updateProfile(
          { fullName: input.fullName },
          auth.csrfToken,
        );
        await updateCaches(updatedUser);
      }
      if (passwordFilled) {
        await changePassword(
          {
            currentPassword: input.currentPassword,
            newPassword: input.newPassword,
            confirmPassword: input.confirmPassword,
          },
          auth.csrfToken,
        );
      }
      return { updatedUser, nameChanged, passwordFilled };
    },
    onSuccess: ({ updatedUser, nameChanged, passwordFilled }) => {
      reset({
        fullName: updatedUser.fullName,
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      if (nameChanged && passwordFilled) {
        setNotice("Đã lưu hồ sơ và cập nhật mật khẩu thành công.");
      } else if (passwordFilled) {
        setNotice("Đã cập nhật mật khẩu thành công.");
      } else {
        setNotice("Đã lưu hồ sơ.");
      }
    },
    onError: (error) => {
      for (const [key, message] of Object.entries(error.fields ?? {})) {
        setError(key, { message });
      }
    },
  });

  const avatar = useMutation({
    mutationFn: (file) => uploadAvatar(file, auth.csrfToken),
    onSuccess: async (data) => {
      await updateCaches(data);
      await client.invalidateQueries({ queryKey: ["profile", "avatar"] });
      setNotice("Đã cập nhật ảnh đại diện.");
    },
  });

  const pickAvatar = (event) => {
    const file = event.target.files?.[0];
    setFileError("");
    setNotice("");
    if (!file) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !/\.(jpe?g|png|webp)$/i.test(file.name)
    )
      setFileError("Chỉ nhận ảnh JPEG, PNG hoặc WebP.");
    else if (file.size > 2 * 1024 ** 2)
      setFileError("Ảnh đại diện tối đa 2 MB.");
    else avatar.mutate(file);
    event.target.value = "";
  };

  return (
    <section className="profile-card">
      <SectionHeading
        icon={UserRound}
        eyebrow="TÀI KHOẢN CỦA BẠN"
        title="Thông tin cá nhân"
      />
      <div className="avatar-row">
        <Avatar user={user} />
        <div>
          <label htmlFor="avatar-file">Ảnh đại diện</label>
          <input
            ref={fileInput}
            id="avatar-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={pickAvatar}
            disabled={avatar.isPending}
          />
          <p className="hint">
            JPEG, PNG hoặc WebP, tối đa 2 MB. Metadata ảnh sẽ được loại bỏ.
          </p>
          {user.avatarStorageStatus && (
            <p
              role={user.avatarStorageStatus === "failed" ? "alert" : "status"}
              className="hint"
            >
              {user.avatarStorageStatus === "uploaded"
                ? "Ảnh đại diện đã được lưu và đồng bộ."
                : user.avatarStorageStatus === "failed"
                  ? "Chưa đồng bộ được ảnh đại diện; vui lòng tải lại ảnh."
                  : "Đang đồng bộ ảnh đại diện…"}
            </p>
          )}
        </div>
      </div>
      {avatar.isPending && <p role="status">Đang cập nhật ảnh…</p>}
      {(fileError || avatar.isError) && (
        <p role="alert" className="field-error">
          {fileError || avatar.error.message}
        </p>
      )}

      <form
        onSubmit={handleSubmit((input) => {
          setNotice("");
          if (!save.isPending) save.mutate(input);
        })}
        noValidate
      >
        <FormField
          label="Họ tên"
          id="profile-name"
          error={errors.fullName?.message}
        >
          <input
            id="profile-name"
            {...register("fullName")}
            autoComplete="name"
            aria-invalid={!!errors.fullName}
            aria-describedby={
              errors.fullName ? "profile-name-error" : undefined
            }
          />
        </FormField>
        <FormField label="Email" id="profile-email">
          <input id="profile-email" value={user.email} readOnly />
        </FormField>

        <div className="profile-password-section">
          <div className="profile-subheading">
            <KeyRound size={18} aria-hidden="true" />
            <div>
              <h3>Đổi mật khẩu</h3>
              <p className="hint">
                Bỏ trống các ô bên dưới nếu bạn không muốn đổi mật khẩu.
              </p>
            </div>
          </div>

          <FormField
            label="Mật khẩu hiện tại"
            id="current-password"
            error={errors.currentPassword?.message}
          >
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              placeholder="Nhập khi muốn đổi mật khẩu"
              {...register("currentPassword")}
              aria-invalid={!!errors.currentPassword}
            />
          </FormField>

          <div className="profile-password-grid">
            <FormField
              label="Mật khẩu mới"
              id="new-password"
              error={errors.newPassword?.message}
            >
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Tối thiểu 8 ký tự"
                {...register("newPassword")}
                aria-invalid={!!errors.newPassword}
              />
            </FormField>
            <FormField
              label="Xác nhận mật khẩu mới"
              id="confirm-password"
              error={errors.confirmPassword?.message}
            >
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                placeholder="Nhập lại mật khẩu mới"
                {...register("confirmPassword")}
                aria-invalid={!!errors.confirmPassword}
              />
            </FormField>
          </div>
        </div>

        {save.isError && (
          <p role="alert" className="field-error">
            {save.error.message}
          </p>
        )}

        <div className="actions">
          <button
            type="button"
            disabled={save.isPending || !isDirty}
            onClick={() => {
              reset({
                fullName: user.fullName,
                currentPassword: "",
                newPassword: "",
                confirmPassword: "",
              });
              save.reset();
              setNotice("");
            }}
          >
            Hủy thay đổi
          </button>
          <button
            className="primary"
            type="submit"
            disabled={!isDirty || save.isPending}
          >
            {save.isPending ? "Đang lưu…" : "Lưu thay đổi"}
          </button>
        </div>
      </form>

      {notice && (
        <p role="status" className="success-text">
          {notice}
        </p>
      )}
    </section>
  );
}

export function ProfilePage() {
  const { data: auth } = useAuth();
  const profile = useQuery({
    queryKey: ["profile", "me", auth?.user.id],
    queryFn: getProfile,
    retry: false,
    refetchInterval: (query) =>
      ["queued", "uploading"].includes(query.state.data?.avatarStorageStatus)
        ? 3000
        : false,
  });
  if (profile.isPending) return <StatusPanel title="Đang tải hồ sơ…" />;
  if (profile.isError)
    return (
      <StatusPanel title="Không thể tải hồ sơ" retry={() => profile.refetch()}>
        <p>{profile.error.message}</p>
      </StatusPanel>
    );
  return <ProfileForm user={profile.data} />;
}
