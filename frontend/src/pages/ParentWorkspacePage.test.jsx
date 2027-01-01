import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ParentWorkspacePage from "./ParentWorkspacePage";
import { api } from "../lib/api";

vi.mock("../lib/api", () => ({
  api: vi.fn(),
}));

vi.mock("../features/auth/useAuth", () => ({
  useAuth: () => ({
    user: {
      id: 10,
      email: "parent@example.com",
      role: "parent",
      full_name: "Test Parent",
    },
  }),
}));

const parentProfile = {
  user_id: 10,
  name: "Test Parent",
  phone: "03001234567",
};

const children = [
  {
    user_id: 21,
    name: "Student One",
    grade_id: "grade-1",
    school: "School One",
    exam_date: "2027-03-15",
    preferred_language: "English",
    date_of_birth: "2012-05-10",
    parent_consent_given: true,
    parent_consent_date: "2026-12-20T10:00:00Z",
  },
  {
    user_id: 22,
    name: "Student Two",
    grade_id: "grade-2",
    school: "School Two",
    exam_date: "2027-04-20",
    preferred_language: "Urdu",
    date_of_birth: "2013-06-12",
    parent_consent_given: false,
    parent_consent_date: null,
  },
];

describe("Parent family workspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    api.mockImplementation(async (url, options = {}) => {
      if (url === "/profiles/parent/me" && options.method === "PATCH") {
        return {
          ...parentProfile,
          name: "Updated Parent",
          phone: "03111234567",
        };
      }
      if (url === "/profiles/parent/me") return parentProfile;
      if (url === "/family/children") return children;
      if (url === "/family/link") return { parent_id: 10, student_id: 22 };
      if (url.includes("/consent")) {
        return {
          student_id: 22,
          consent_given: true,
          consent_date: "2026-12-26T10:00:00Z",
          consent_parent_id: 10,
        };
      }
      if (url.includes("/curriculum/grades")) return [];
      return [];
    });
  });

  it("displays parent profile and linked student information", async () => {
    render(<ParentWorkspacePage />);

    expect(await screen.findByText("Test Parent")).toBeInTheDocument();
    expect(screen.getByText(/03001234567/)).toBeInTheDocument();

    const profilePanel = document.getElementById("parent-panel-profile");
    expect(profilePanel).not.toBeNull();
    expect(profilePanel).not.toHaveTextContent("Student One");

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    const studentOneMatches = await screen.findAllByText("Student One");
    const studentTwoMatches = screen.getAllByText("Student Two");

    expect(studentOneMatches.length).toBeGreaterThan(0);
    expect(studentTwoMatches.length).toBeGreaterThan(0);

    expect(screen.getAllByText(/Exam date:/)).toHaveLength(2);
    expect(screen.getByText(/Tutor language: English/)).toBeInTheDocument();
    expect(screen.getByText(/Tutor language: Urdu/)).toBeInTheDocument();
    expect(screen.getByText(/Consent recorded:/)).toBeInTheDocument();
  });

  it("submits an invite code to link another student", async () => {
    render(<ParentWorkspacePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    const codeInput = await screen.findByLabelText("Student invite code");

    fireEvent.change(codeInput, {
      target: { value: "ABC234" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Link student" }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        "/family/link",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ code: "ABC234" }),
        }),
      );
    });

    expect(
      await screen.findByText("Student linked successfully."),
    ).toBeInTheDocument();
  });

  it("rejects an invalid invite code before calling the API", async () => {
    render(<ParentWorkspacePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    const codeInput = await screen.findByLabelText("Student invite code");

    fireEvent.change(codeInput, {
      target: { value: "ABC" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Link student" }));

    expect(
      await screen.findByText(/six-character invite code/i),
    ).toBeInTheDocument();

    expect(api).not.toHaveBeenCalledWith("/family/link", expect.anything());
  });

  it("blocks consent when a linked student has no date of birth", async () => {
    api.mockImplementation(async (url) => {
      if (url === "/profiles/parent/me") return parentProfile;
      if (url === "/family/children") {
        return [{
          user_id: 23,
          name: "Student Without DOB",
          grade_id: "grade-3",
          school: "School Three",
          exam_date: null,
          preferred_language: "English",
          date_of_birth: null,
          parent_consent_given: false,
          parent_consent_date: null,
        }];
      }
      return [];
    });

    render(<ParentWorkspacePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    expect(await screen.findByText(
      "Date of birth required or invalid for consent check",
    )).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Give consent" }))
      .not.toBeInTheDocument();

    expect(api).not.toHaveBeenCalledWith(
      "/family/children/23/consent", expect.anything(),
    );
  });

  it("does not request parental consent for an adult student", async () => {
    api.mockImplementation(async (url) => {
      if (url === "/profiles/parent/me") return parentProfile;
      if (url === "/family/children") {
        return [{
          user_id: 24,
          name: "Adult Student",
          grade_id: "grade-4",
          school: "School Four",
          exam_date: null,
          preferred_language: "English",
          date_of_birth: "2000-01-01",
          parent_consent_given: false,
          parent_consent_date: null,
        }];
      }
      return [];
    });

    render(<ParentWorkspacePage />);
    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    expect(await screen.findByText(
      "Parental consent not required (18+)",
    )).toBeInTheDocument();

    expect(screen.queryByRole("button", { name: "Give consent" }))
      .not.toBeInTheDocument();

    expect(api).not.toHaveBeenCalledWith(
      "/family/children/24/consent", expect.anything(),
    );
  });

  it.each(["not-a-date", "2099-01-01"])(
    "blocks consent for invalid or future DOB %s",
    async (dateOfBirth) => {
      api.mockImplementation(async (url) => {
        if (url === "/profiles/parent/me") return parentProfile;
        if (url === "/family/children") {
          return [{
            user_id: 25,
            name: "Student With Invalid DOB",
            grade_id: "grade-5",
            school: "School Five",
            exam_date: null,
            preferred_language: "English",
            date_of_birth: dateOfBirth,
            parent_consent_given: false,
            parent_consent_date: null,
          }];
        }
        return [];
      });

      render(<ParentWorkspacePage />);
      fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

      expect(await screen.findByText(
        "Date of birth required or invalid for consent check",
      )).toBeInTheDocument();

      expect(screen.queryByRole("button", { name: "Give consent" }))
        .not.toBeInTheDocument();

      expect(api).not.toHaveBeenCalledWith(
        "/family/children/25/consent", expect.anything(),
      );
    },
  );

  it("submits parental consent for a linked student", async () => {
    render(<ParentWorkspacePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    const consentButton = await screen.findByRole("button", {
      name: "Give consent",
    });

    fireEvent.click(consentButton);

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        "/family/children/22/consent",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ consent_given: true }),
        }),
      );
    });

    expect(
      await screen.findByText("Parental consent recorded successfully."),
    ).toBeInTheDocument();
  });

  it("saves the edited parent name and phone and displays the updated profile", async () => {
    render(<ParentWorkspacePage />);

    const nameInput = await screen.findByLabelText("Full name");
    const phoneInput = screen.getByLabelText("Phone number (optional)");

    fireEvent.change(nameInput, { target: { value: "Updated Parent" } });
    fireEvent.change(phoneInput, { target: { value: "03111234567" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        "/profiles/parent/me",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            name: "Updated Parent",
            phone: "03111234567",
          }),
        }),
      );
    });

    expect(
      await screen.findByText("Parent profile updated successfully."),
    ).toBeInTheDocument();
    expect(nameInput).toHaveValue("Updated Parent");
    expect(phoneInput).toHaveValue("03111234567");
  });

  it("rejects an empty parent name without sending a PATCH request", async () => {
    render(<ParentWorkspacePage />);

    const nameInput = await screen.findByLabelText("Full name");
    fireEvent.change(nameInput, { target: { value: "   " } });

    // Bypass browser required-field validation to exercise handler validation.
    fireEvent.submit(nameInput.closest("form"));

    expect(
      await screen.findByText("Enter your name before saving your profile."),
    ).toBeInTheDocument();

    expect(api).not.toHaveBeenCalledWith(
      "/profiles/parent/me",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("displays an API error when saving the parent profile fails", async () => {
    api.mockImplementation(async (url, options = {}) => {
      if (url === "/profiles/parent/me" && options.method === "PATCH") {
        throw new Error("Profile update rejected.");
      }
      if (url === "/profiles/parent/me") return parentProfile;
      if (url === "/family/children") return children;
      if (url.includes("/curriculum/grades")) return [];
      return [];
    });

    render(<ParentWorkspacePage />);

    const nameInput = await screen.findByLabelText("Full name");
    fireEvent.change(nameInput, { target: { value: "Changed Name" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    expect(
      await screen.findByText("Profile update rejected."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Parent profile updated successfully."),
    ).not.toBeInTheDocument();
  });

  it("keeps the three workspace sections separated into tabs", async () => {
    render(<ParentWorkspacePage />);

    expect(await screen.findByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const profilePanel = document.getElementById("parent-panel-profile");
    const linkPanel = document.getElementById("parent-panel-link");
    const curriculumPanel = document.getElementById(
      "parent-panel-curriculum",
    );

    expect(profilePanel).not.toHaveAttribute("hidden");
    expect(linkPanel).toHaveAttribute("hidden");
    expect(curriculumPanel).toHaveAttribute("hidden");

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    expect(
      await screen.findByLabelText("Student invite code"),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Link Student" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(linkPanel).not.toHaveAttribute("hidden");
    expect(profilePanel).toHaveAttribute("hidden");
    expect(curriculumPanel).toHaveAttribute("hidden");
  });

  it("opens the Curriculum tab when View curriculum is selected", async () => {
    render(<ParentWorkspacePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Link Student" }));

    const viewButtons = await screen.findAllByRole("button", {
      name: /View curriculum/,
    });
    fireEvent.click(viewButtons[0]);

    expect(
      await screen.findByRole("heading", { name: "Student One's curriculum" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Curriculum" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
