import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid user session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const nowIso = new Date().toISOString();

    if (req.method === "GET") {
      await adminClient
        .from("attendance_sessions")
        .update({ is_active: false })
        .lt("expires_at", nowIso)
        .eq("is_active", true);

      const { data, error } = await adminClient
        .from("attendance_sessions")
        .select("id, subject_id, session_date, expires_at, subjects(code, name), faculty:profiles!faculty_id(name)")
        .eq("is_active", true)
        .gte("expires_at", nowIso)
        .order("id", { ascending: false });

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ sessions: data || [] }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (req.method === "POST") {
      const { data: callerProfile } = await adminClient
        .from("profiles")
        .select("role")
        .eq("id", userData.user.id)
        .single();

      if (callerProfile?.role !== "student") {
        return new Response(JSON.stringify({ error: "Only students can check in using a code" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const body = await req.json();
      const code = String(body.code || "").trim().toUpperCase();
      if (!code) {
        return new Response(JSON.stringify({ error: "Check-in code is required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: session } = await adminClient
        .from("attendance_sessions")
        .select("id, subject_id, faculty_id, session_date, expires_at, subjects(code, name)")
        .eq("code", code)
        .eq("is_active", true)
        .gte("expires_at", nowIso)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!session) {
        return new Response(JSON.stringify({ error: "Invalid or expired Smart Check-In code" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { error: upsertErr } = await adminClient
        .from("attendance")
        .upsert(
          {
            student_id: userData.user.id,
            subject_id: session.subject_id,
            attendance_date: session.session_date,
            status: "present",
            marked_by: session.faculty_id,
            source: "smart_code",
          },
          { onConflict: "student_id,subject_id,attendance_date" }
        );

      if (upsertErr) {
        return new Response(JSON.stringify({ error: upsertErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          checked_in: true,
          subject_code: session.subjects?.code,
          subject_name: session.subjects?.name,
          date: session.session_date,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
